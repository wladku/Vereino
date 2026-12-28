// P-07 createAccount (V-2): the platform owns users and invitations. An account is written in the platform's invited
// state (confirmed, no password; the same row, role links and CRUD side effects as `auth.users.create`) and the club's
// own invitation is sent by `sendAccountInvitation` (#1798): the platform command's `sendInviteEmail` sends a bare
// "You have been invited" with no club name, sender or locale of the person, and offers no seam to replace it. The pilot
// club seed's invited user without any e-mail is `sendInviteEmail: false`. The calling `people` command applies
// `accountAgePolicy` first, throws its own codes and stores the returned `userId` on the person. `accountEmail` reads
// the login e-mail of such an account for the person record's "Account" tab (#84).
// People life-cycle spec phase L1 (REQ-L01, REQ-L02, DD-L02; #303): `accountView` reads the account state from the
// platform user, never storing it; "Send the invitation again" and an invited account's changed login e-mail send the
// club's own invitation with the caller's 7-day personal invitation link (`sendInvitationAgain`, #1872, #1897; it
// replaced the V-L01 fallback, the platform's 60-minute reset e-mail), rendered in the person's locale (AC-F11, #584);
// `updateAccount` and `closeAccount` run the platform commands `auth.users.update` (`email`, `isConfirmed`)
// and `auth.users.delete`.
import { UniqueConstraintViolationException } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { PasswordReset, Role, User, UserRole } from '@open-mercato/core/modules/auth/data/entities'
import { computeEmailHash, emailHashLookupValues } from '@open-mercato/core/modules/auth/lib/emailHash'
import InviteUserEmail from '@open-mercato/core/modules/auth/emails/InviteUserEmail'
import { INVITE_TOKEN_TTL_MS } from '@open-mercato/core/modules/auth/lib/inviteToken'
import { withTenantHintUrl } from '@open-mercato/core/modules/auth/lib/tenantHint'
import { generateAuthToken, hashAuthToken } from '@open-mercato/core/modules/auth/lib/tokenHash'
import type { CommandBus, CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { emitCrudSideEffects } from '@open-mercato/shared/lib/commands/helpers'
import type { CrudEventsConfig, CrudIndexerConfig } from '@open-mercato/shared/lib/crud/types'
import type { DataEngine } from '@open-mercato/shared/lib/data/engine'
import { isCrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import { resolveDefaultEmailFromAddress } from '@open-mercato/shared/lib/email/config'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { TranslateWithFallbackFn } from '@open-mercato/shared/lib/i18n/translate'
import { AppOriginRejectedError, assertAllowedAppOrigin, getSecurityEmailBaseUrl } from '@open-mercato/shared/lib/url'
import { accountState, senderWithDisplayName, type AccountState } from '@vereino/core'
import { foundationErrors } from '../api/errors'
import { originCheckEnv } from '../lib/email-link-origin'
import {
  clubSenderName,
  memberInvitationCopy,
  type InvitationCopy,
  type InvitationParams,
} from '../lib/invitation-copy'
import { setupTokenShape } from '../lib/password-reset'
import { emailSender } from './email-sender'
import { renderLocalized } from './localized'

const logger = createLogger('foundation').child({ component: 'accounts' })

export type CreateAccountInput = {
  email: string
  /** The full `auth` role list, usually `desiredRoles(...)` of the person. */
  roles: readonly string[]
  /** Display name of the user. */
  name?: string | null
  /**
   * `false`: the user is created in the invited state (no password) and no invitation is sent; the club hands over the
   * personal invitation link (#888) instead. Only the pilot club seed (`club_core seed-pilot`, Q-PL05; #968) and the
   * operator account of `pilot_register init-operator-scope` (which then sends its own invitation in `--locale`, #999)
   * pass it; no route or command input exposes it. Default `true`.
   */
  sendInviteEmail?: boolean
  /**
   * The club whose invitation is sent (#1798); required unless `sendInviteEmail` is `false`. The e-mail names the club,
   * comes from "<club> via Vereino", is rendered in `locale` (the person's, `localeForPerson`) and links to `linkBase`,
   * the club's own address (`APP_URL` when null).
   */
  invitation?: { clubName: string; locale: string | null; linkBase?: string | null }
  /**
   * The actor of the audit entry the write leaves (#1051), a platform system actor reference `system:<who>` such as the
   * shell command that creates the account. Default: the session user of `ctx`, else
   * `system:foundation.accounts.create_invited`.
   */
  auditActor?: `system:${string}`
}

/** The audit entry of an account `createInvitedUser` writes (#1051); the platform command logs its own. */
export const INVITED_ACCOUNT_AUDIT = {
  commandId: 'foundation.accounts.create_invited',
  resourceKind: 'auth.user',
  defaultActor: 'system:foundation.accounts.create_invited',
} as const

type ActionLogWriter = { log(input: Record<string, unknown>, transactionalEm?: EntityManager): Promise<unknown> }

export type CreateAccountResult = {
  userId: string
  /** The account exists but the invitation e-mail failed; the UI offers "Resend" (`api/users/resend-invite`). */
  warning?: 'invite_email_failed'
}

/** The platform rejects an e-mail already used in the tenant with a 400 whose detail is `email` / `duplicate`. */
function isDuplicateEmailError(error: unknown): boolean {
  if (!isCrudHttpError(error) || error.status !== 400) return false
  const details: unknown = error.body.details
  if (!Array.isArray(details)) return false
  return details.some((detail: unknown) => {
    const { path, code } = (detail ?? {}) as { path?: unknown; code?: unknown }
    return code === 'duplicate' && Array.isArray(path) && path[0] === 'email'
  })
}

/**
 * Creates the user in the organization of `ctx` (the session's selected organization) in the invited state and sends
 * the club's invitation (#1798): `sendAccountInvitation` with the `member` copy — the club's name in the subject, who
 * invites and why, the 48-hour link to set the password, sent as "<club> via Vereino" in `input.invitation.locale`.
 * The platform's own invitation e-mail is never sent. A duplicate e-mail becomes 409 `email_taken`; a failed e-mail
 * leaves the account and returns `invite_email_failed`.
 */
export async function createAccount(
  input: CreateAccountInput,
  ctx: CommandRuntimeContext,
): Promise<CreateAccountResult> {
  const organizationId = ctx.selectedOrganizationId ?? ctx.auth?.orgId
  if (!organizationId || ctx.organizationScope?.selectionRejected) return foundationErrors.throw('scope_denied')
  if (input.sendInviteEmail !== false && !input.invitation) {
    throw new Error('[internal] createAccount: the club invitation is required to send the invitation e-mail')
  }
  const created = await createInvitedUser(input, organizationId, ctx)
  const scope = { tenantId: created.tenantId, organizationId }
  // The side effects `auth.users.create` emits after its write: the persistent `auth.user.created` and the index.
  await emitCrudSideEffects({
    dataEngine: ctx.container.resolve<DataEngine>('dataEngine'),
    action: 'created',
    entity: created.user,
    identifiers: { id: created.user.id, ...scope },
    events: AUTH_USER_EVENTS,
    indexer: AUTH_USER_INDEXER,
  })
  if (!input.invitation || input.sendInviteEmail === false) return { userId: created.user.id }
  const { clubName, locale, linkBase } = input.invitation
  const sent = await sendAccountInvitation(ctx.container, scope, created.user.id, clubName, locale, 'member', linkBase)
  return { userId: created.user.id, ...(sent.warning ? { warning: sent.warning } : {}) }
}

/** The CRUD events of `auth.users.create` (the platform's `userCrudEvents`, whose command file is not imported). */
const AUTH_USER_EVENTS: CrudEventsConfig = {
  module: 'auth',
  entity: 'user',
  persistent: true,
  buildPayload: (event) => ({
    id: event.identifiers.id,
    organizationId: event.identifiers.organizationId,
    tenantId: event.identifiers.tenantId,
  }),
}

/** The query index entry of `auth.users.create` (the platform's `userCrudIndexer`). */
const AUTH_USER_INDEXER: CrudIndexerConfig = {
  entityType: 'auth:user',
  buildUpsertPayload: (event) => ({
    entityType: 'auth:user',
    recordId: event.identifiers.id,
    organizationId: event.identifiers.organizationId,
    tenantId: event.identifiers.tenantId,
  }),
  buildDeletePayload: (event) => ({
    entityType: 'auth:user',
    recordId: event.identifiers.id,
    organizationId: event.identifiers.organizationId,
    tenantId: event.identifiers.tenantId,
  }),
}

/**
 * The user of `createAccount`. The platform command `auth.users.create` needs a password or its own invitation e-mail,
 * so this writes the user the way the platform's own tenant setup (`setupInitialTenant`) writes a first administrator:
 * confirmed, no password (the invited state of `accountState`), the roles linked, no reset token and no e-mail. The
 * roles come from the caller (the person's desired roles), never from a request. The duplicate check is the command's:
 * the e-mail anywhere in the tenant is `email_taken`. It writes the audit entry the command would have written
 * (`INVITED_ACCOUNT_AUDIT`, actor `input.auditActor`, else the session user; #1051).
 */
async function createInvitedUser(
  input: CreateAccountInput,
  organizationId: string,
  ctx: CommandRuntimeContext,
): Promise<{ user: User; tenantId: string }> {
  const tenantId = ctx.organizationScope?.tenantId ?? ctx.auth?.tenantId
  if (!tenantId) return foundationErrors.throw('scope_denied')
  const actor = input.auditActor ?? ctx.auth?.sub ?? INVITED_ACCOUNT_AUDIT.defaultActor
  const em = ctx.container.resolve<EntityManager>('em').fork()
  try {
    return await em.transactional(async (tem) => {
      const duplicate = await findOneWithDecryption(
        tem,
        User,
        { emailHash: { $in: emailHashLookupValues(input.email) }, tenantId, deletedAt: null },
        {},
        { tenantId: null, organizationId: null },
      )
      if (duplicate) return foundationErrors.throw('email_taken')
      const roles = await tem.find(Role, { tenantId, name: { $in: [...input.roles] }, deletedAt: null })
      if (roles.length !== new Set(input.roles).size) throw new Error('[internal] createAccount: unknown role')
      const user = tem.create(User, {
        email: input.email,
        emailHash: computeEmailHash(input.email),
        passwordHash: null,
        organizationId,
        tenantId,
        ...(input.name ? { name: input.name } : {}),
        isConfirmed: true,
        createdAt: new Date(),
      })
      tem.persist(user)
      for (const role of roles) tem.persist(tem.create(UserRole, { user, role, createdAt: new Date() }))
      await tem.flush()
      // The platform audit entry `auth.users.create` would have written (#1051), in the same transaction: no account
      // without its trace. Ids and role names only; no e-mail, password or token.
      await ctx.container.resolve<ActionLogWriter>('actionLogService').log(
        {
          tenantId,
          organizationId,
          actorUserId: actor,
          commandId: INVITED_ACCOUNT_AUDIT.commandId,
          actionLabel: 'Create invited user',
          resourceKind: INVITED_ACCOUNT_AUDIT.resourceKind,
          resourceId: user.id,
          executionState: 'done',
          snapshotAfter: { id: user.id, organizationId, tenantId, roles: roles.map((role) => role.name) },
        },
        tem,
      )
      return { user, tenantId }
    })
  } catch (error: unknown) {
    // A concurrent create of the same e-mail in the tenant hits the platform's unique index, as in the command.
    if (error instanceof UniqueConstraintViolationException) return foundationErrors.throw('email_taken')
    throw error
  }
}

/**
 * The login e-mail of the platform user `userId`, or null when the user is gone or belongs to another tenant or
 * organization than `scope` (fail closed: an id stored on a record never reads a user outside its club).
 */
export async function accountEmail(
  container: AwilixContainer,
  scope: { tenantId: string; organizationId: string },
  userId: string,
): Promise<string | null> {
  const user = await scopedUser(container, scope, userId)
  return user?.email ?? null
}

type AccountScope = { tenantId: string; organizationId: string }

/**
 * The live platform user `userId` inside `scope`, or null (gone, or of another tenant or organization). Read with `em`
 * when given — a command's write transaction, so no second pooled connection (#836) — on a fork with its own identity
 * map; otherwise on a fork of the request's EntityManager.
 */
async function scopedUser(
  container: AwilixContainer,
  scope: AccountScope,
  userId: string,
  em?: EntityManager,
): Promise<User | null> {
  return findOneWithDecryption(
    em ? em.fork({ keepTransactionContext: true }) : container.resolve<EntityManager>('em').fork(),
    User,
    { id: userId, tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null },
    {},
    scope,
  )
}

/** The account of a person as the "Account" tab reads it (`GET /api/people/persons/{id}` → `account`). */
export type AccountView = {
  state: AccountState
  /** The login e-mail; null without an account in the club's scope. */
  email: string | null
  /** When the platform user was created (the first invitation). */
  invitedAt: string | null
  lastSignInAt: string | null
}

const NO_ACCOUNT: AccountView = { state: 'none', email: null, invitedAt: null, lastSignInAt: null }

function isoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/**
 * The state of the account `userId` (DD-L02): read from the platform user, never stored. A missing id, a deleted user
 * and a user outside the club's tenant and organization all read as `none` (fail closed, as `accountEmail` does).
 */
export async function accountView(
  container: AwilixContainer,
  scope: AccountScope,
  userId: string | null | undefined,
  em?: EntityManager,
): Promise<AccountView> {
  if (!userId) return NO_ACCOUNT
  const user = await scopedUser(container, scope, userId, em)
  if (!user) return NO_ACCOUNT
  const lastSignInAt = user.lastLoginAt ?? null
  return {
    state: accountState({
      hasPassword: Boolean(user.passwordHash),
      lastSignInAt,
      isConfirmed: user.isConfirmed,
    }),
    email: user.email,
    invitedAt: isoOrNull(user.createdAt),
    lastSignInAt: isoOrNull(lastSignInAt),
  }
}

/** The state and first invitation of an account, as `accountView` reads it, without the login e-mail. */
export type AccountStateView = Pick<AccountView, 'state' | 'invitedAt'>

/**
 * The account of every user among `userIds` in the club's scope (DD-L02, the same reading as `accountView`), in one
 * query and without reading the login e-mail; users of another tenant or organization, deleted users and unknown ids
 * are left out (the caller reads them as `none`). For a list of persons (family invitations spec; #1846).
 */
export async function accountStates(
  container: AwilixContainer,
  scope: AccountScope,
  userIds: readonly string[],
  em?: EntityManager,
): Promise<Map<string, AccountStateView>> {
  const unique = [...new Set(userIds)]
  const states = new Map<string, AccountStateView>()
  if (unique.length === 0) return states
  const reader = em ?? container.resolve<EntityManager>('em').fork()
  const users = await reader.find(
    User,
    { id: { $in: unique }, tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null },
    { fields: ['id', 'passwordHash', 'lastLoginAt', 'isConfirmed', 'createdAt'] },
  )
  for (const user of users) {
    states.set(user.id, {
      state: accountState({
        hasPassword: Boolean(user.passwordHash),
        lastSignInAt: user.lastLoginAt ?? null,
        isConfirmed: user.isConfirmed,
      }),
      invitedAt: isoOrNull(user.createdAt),
    })
  }
  return states
}

/**
 * The addresses among `emails` that are already the login of a user anywhere in the club's tenant (the duplicate rule
 * of `createAccount`: `email_taken`), matched by the e-mail hash in one query; nothing is decrypted. Returns the
 * addresses as given.
 */
export async function takenLogins(
  container: AwilixContainer,
  scope: Pick<AccountScope, 'tenantId'>,
  emails: readonly string[],
  em?: EntityManager,
): Promise<Set<string>> {
  const unique = [...new Set(emails)]
  const taken = new Set<string>()
  if (unique.length === 0) return taken
  const lookups = new Map(unique.map((email) => [email, emailHashLookupValues(email)]))
  const reader = em ?? container.resolve<EntityManager>('em').fork()
  const users = await reader.find(
    User,
    { emailHash: { $in: [...new Set([...lookups.values()].flat())] }, tenantId: scope.tenantId, deletedAt: null },
    { fields: ['id', 'emailHash'] },
  )
  const hashes = new Set(users.map((user) => user.emailHash).filter((hash): hash is string => Boolean(hash)))
  for (const [email, values] of lookups) if (values.some((value) => hashes.has(value))) taken.add(email)
  return taken
}

/**
 * The users among `userIds` whose account is `active` (DD-L02, the same reading as `accountView`) and was created
 * before `createdBefore` — the "Accounts" leading indicator of the pilot (E27-S03, #820). Users of another tenant or
 * organization, deleted users and unknown ids are never returned. One query; no e-mail is read.
 */
export async function activeAccountUserIds(
  container: AwilixContainer,
  scope: AccountScope,
  userIds: readonly string[],
  createdBefore: Date,
): Promise<Set<string>> {
  const unique = [...new Set(userIds)]
  if (unique.length === 0) return new Set()
  const em = container.resolve<EntityManager>('em').fork()
  const users = await em.find(
    User,
    { id: { $in: unique }, tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null },
    { fields: ['id', 'passwordHash', 'lastLoginAt', 'isConfirmed', 'createdAt'] },
  )
  const active = new Set<string>()
  for (const user of users) {
    const state = accountState({
      hasPassword: Boolean(user.passwordHash),
      lastSignInAt: user.lastLoginAt ?? null,
      isConfirmed: user.isConfirmed,
    })
    if (state === 'active' && user.createdAt.getTime() < createdBefore.getTime()) active.add(user.id)
  }
  return active
}

/**
 * Every user of the club's tenant and organization whose account is `active` (DD-L02, the same reading as
 * `activeAccountUserIds`), with its last sign-in (null when it never signed in) — the sign-in counts of the operator
 * usage statistics (operator usage statistics spec DD-US05, #1396). Deleted users and users of another tenant or
 * organization are never returned. One query in the caller's `em`; no e-mail is read.
 */
export async function activeAccountSignIns(em: EntityManager, scope: AccountScope): Promise<Map<string, Date | null>> {
  const users = await em.find(
    User,
    { tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null },
    { fields: ['id', 'passwordHash', 'lastLoginAt', 'isConfirmed'] },
  )
  const active = new Map<string, Date | null>()
  for (const user of users) {
    const lastSignInAt = user.lastLoginAt ?? null
    const state = accountState({ hasPassword: Boolean(user.passwordHash), lastSignInAt, isConfirmed: user.isConfirmed })
    if (state === 'active') active.set(user.id, lastSignInAt)
  }
  return active
}

/**
 * The ids of the club's users (not deleted) whose account was created in `[from, to)` — the adoption counts of the
 * usage statistics (#1951). One query in the caller's `em`; only ids, no e-mail.
 */
export async function accountIdsCreatedBetween(
  em: EntityManager,
  scope: AccountScope,
  from: Date,
  to: Date,
): Promise<Set<string>> {
  const users = await em.find(
    User,
    {
      tenantId: scope.tenantId,
      organizationId: scope.organizationId,
      deletedAt: null,
      createdAt: { $gte: from, $lt: to },
    },
    { fields: ['id'] },
  )
  return new Set(users.map((user) => user.id))
}

/**
 * The platform's request-origin check of a security e-mail, with the origin of `linkBase` (a club's address) allowed
 * as well (#1329); a refused origin is 403 `origin_rejected`, never the platform error's 500. Exported for a caller
 * that makes its own link before `sendInvitationAgain` (#1872): it checks first, so a refused host makes no link.
 */
export async function assertLinkRequestOrigin(
  request: Request | null | undefined,
  linkBase: string | null | undefined,
): Promise<void> {
  const env = originCheckEnv(process.env, linkBase)
  if (!request || !env) return
  try {
    assertAllowedAppOrigin(request, env)
  } catch (error: unknown) {
    if (error instanceof AppOriginRejectedError) return foundationErrors.throw('origin_rejected')
    throw error
  }
}

export type ResendInvitationResult = {
  sentAt: string
  /** The link exists but the e-mail failed; the action stays available. */
  warning?: 'invite_email_failed'
}

export type AccountInvitationResult = {
  /** When the link stops working (the platform's invitation lifetime, 48 hours). */
  expiresAt: string
  /** The link exists but the e-mail failed; the operator sends it again. */
  warning?: 'invite_email_failed'
}

export type AccountInvitationVariant = 'club' | 'member' | 'operator'

/** The club's member invitation as its recipient reads it, without the link (#1899). */
export type MemberInvitationPreview = InvitationCopy['copy'] & {
  /** The locale it is rendered in (an unknown one falls back to `en`). */
  locale: string
  /** The sender's display name ("<club> via Vereino"). */
  senderName: string
  /** The whole `From` header, or `null` when the instance has no sender address. */
  from: string | null
  subject: string
}

/**
 * The club's member invitation of `createAccount` rendered in `locale`, from the same copy and sender as the e-mail
 * (`memberInvitationCopy`, `clubSenderName`), for the preview before a bulk invitation (#1899). Reads and writes
 * nothing: no user, no link, no delivery.
 */
export async function memberInvitationPreview(
  clubName: string,
  locale: string | null,
): Promise<MemberInvitationPreview> {
  const params = { club: clubName }
  return renderLocalized(locale, (translate, resolved) => {
    const { subject, copy } = memberInvitationCopy(translate, params)
    const senderName = clubSenderName(translate, params)
    return {
      locale: resolved,
      senderName,
      from: senderWithDisplayName(senderName, resolveDefaultEmailFromAddress()),
      subject,
      ...copy,
    }
  })
}

/** The invitation of a club's first administrator. */
function clubInvitationCopy(translate: TranslateWithFallbackFn, params: InvitationParams): InvitationCopy {
  return {
    subject: translate('foundation.account.clubInvitation.subject', 'Your invitation to {club}', params),
    copy: {
      preview: translate('foundation.account.clubInvitation.preview', 'Set up your account', params),
      title: translate('foundation.account.clubInvitation.title', 'You are the administrator of {club}', params),
      body: translate(
        'foundation.account.clubInvitation.body',
        'An account was created for you as the administrator of {club}. Click the link below to set your password. This link will expire in 48 hours.',
        params,
      ),
      cta: translate('foundation.account.clubInvitation.cta', 'Set up your password', params),
      hint: translate(
        'foundation.account.clubInvitation.hint',
        'If you did not expect this invitation, you can safely ignore this e-mail.',
        params,
      ),
    },
  }
}

/**
 * The club's invitation sent again by staff (#1872): the member copy's tone, with a personal invitation link that
 * lives `days` days (the club's invitation page, not the password page).
 */
function memberInvitationAgainCopy(
  translate: TranslateWithFallbackFn,
  params: InvitationParams & { days: number },
): InvitationCopy {
  return {
    subject: translate('foundation.account.memberInvitationAgain.subject', '{club} sent your invitation again', params),
    copy: {
      preview: translate('foundation.account.memberInvitationAgain.preview', 'Join {club} in Vereino', params),
      title: translate('foundation.account.memberInvitationAgain.title', 'Invitation from {club}', params),
      body: translate(
        'foundation.account.memberInvitationAgain.body',
        '{club} sent you its invitation to Vereino again: the app in which the club shares training sessions, attendance and news with its members and their families. Open the invitation and set your password to sign in. The link is valid for {days} days.',
        params,
      ),
      cta: translate('foundation.account.memberInvitationAgain.cta', 'Open the invitation', params),
      hint: translate(
        'foundation.account.memberInvitationAgain.hint',
        'If you did not expect this invitation or it reached you by mistake, ignore this e-mail: without a password the account stays inactive.',
        params,
      ),
    },
  }
}

export type InvitationAgainInput = {
  clubName: string
  /** The person's locale (`localeForPerson`), never the administrator's request. */
  locale: string | null
  /** The caller's link, already made: the club's personal invitation page on the club's address. */
  inviteUrl: string
  /** How many days the link lives, named in the e-mail. */
  validDays: number
}

/**
 * Sends the club's invitation again (#1872) to the login e-mail of the invited user `userId`, with the link the
 * caller made (`people`' 7-day personal invitation link, as the E53 reminder, DD-FI10), never the platform's
 * 60-minute reset link. Sent as "<club> via Vereino" in `input.locale`, with the member copy's
 * tone ("sent again"). A user outside `scope` answers `scope_denied`. A failed e-mail is the `invite_email_failed`
 * warning; the link stays valid. The caller checks the account state and the request's origin
 * (`assertLinkRequestOrigin`) before it makes the link.
 */
export async function sendInvitationAgain(
  container: AwilixContainer,
  scope: AccountScope,
  userId: string,
  input: InvitationAgainInput,
): Promise<ResendInvitationResult> {
  const user = await scopedUser(container, scope, userId)
  if (!user) return foundationErrors.throw('scope_denied')
  const sentAt = new Date().toISOString()
  const params = { club: input.clubName, days: input.validDays }
  const { subject, copy, from } = await renderLocalized(input.locale, (translate) => ({
    ...memberInvitationAgainCopy(translate, params),
    from: senderWithDisplayName(clubSenderName(translate, params), resolveDefaultEmailFromAddress()),
  }))
  try {
    await emailSender(container).send({
      to: user.email,
      ...(from ? { from } : {}),
      subject,
      // Called, not `createElement`-ed, as the platform does: the e-mail capture of test mode reads the expanded tree.
      react: InviteUserEmail({ inviteUrl: input.inviteUrl, copy }),
      tenantId: scope.tenantId,
      organizationId: scope.organizationId,
    })
  } catch (error: unknown) {
    logger.error('Failed to send the invitation again', { err: error, userId: user.id })
    return { sentAt, warning: 'invite_email_failed' }
  }
  return { sentAt }
}

/** The invitation of the operator's account of the pilot register (#999): it administers no club. */
function operatorInvitationCopy(translate: TranslateWithFallbackFn, params: InvitationParams): InvitationCopy {
  return {
    subject: translate('foundation.account.operatorInvitation.subject', 'Your Vereino operator account', params),
    copy: {
      preview: translate('foundation.account.operatorInvitation.preview', 'Set up your account', params),
      title: translate('foundation.account.operatorInvitation.title', 'Your operator account is ready', params),
      body: translate(
        'foundation.account.operatorInvitation.body',
        'A Vereino operator account was created for you. Click the link below to set your password. This link will expire in 48 hours.',
        params,
      ),
      cta: translate('foundation.account.operatorInvitation.cta', 'Set up your password', params),
      hint: translate(
        'foundation.account.operatorInvitation.hint',
        'If you did not expect this invitation, you can safely ignore this e-mail.',
        params,
      ),
    },
  }
}

/**
 * Invites the first administrator of a club the operator created (many clubs spec J-M01 step 3; #630): the platform's
 * own invitation — a one-time link to set the password, valid 48 hours (`INVITE_TOKEN_TTL_MS`), stored only as its
 * hash, the same row the platform's "Resend invite" writes — sent in the club's name. The link is tied to the user
 * row, not looked up by e-mail, so it reaches this user even when the address has an account in another club; earlier
 * unused links of the user stop working. Rendered in `locale` (the club's language). No password is ever set or shown
 * by the operator. A user outside `scope` answers `scope_denied`. `variant` picks the copy: `club` (default) for a
 * club's administrator, `member` for every other account a club creates (`createAccount`, #1798), `operator` for the
 * operator's own account of the pilot register (`pilot_register
 * init-operator-scope`, #999), which administers no club and whose copy names no club.
 * `linkBase` is the club's own address (many clubs spec REQ-M03; #1376): the CLI has no request, so without it the
 * link falls back to `APP_URL`. A club invitation is sent as "<club> via Vereino" (Q-M03); the operator's keeps the
 * instance's default sender.
 */
export async function sendAccountInvitation(
  container: AwilixContainer,
  scope: AccountScope,
  userId: string,
  clubName: string,
  locale: string | null,
  variant: AccountInvitationVariant = 'club',
  linkBase?: string | null,
): Promise<AccountInvitationResult> {
  const em = container.resolve<EntityManager>('em').fork()
  const user = await findOneWithDecryption(
    em,
    User,
    { id: userId, tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null },
    {},
    scope,
  )
  if (!user) return foundationErrors.throw('scope_denied')
  const rawToken = generateAuthToken()
  const expiresAt = new Date(Date.now() + INVITE_TOKEN_TTL_MS)
  // As the platform's "Resend invite": every earlier unused link stops working, so only the newest one sets the password.
  await em.nativeUpdate(PasswordReset, { user: user.id, usedAt: null }, { usedAt: new Date() })
  await em
    .persist(em.create(PasswordReset, { user, token: hashAuthToken(rawToken), expiresAt, createdAt: new Date() }))
    .flush()
  const base = linkBase?.trim().replace(/\/+$/, '') || getSecurityEmailBaseUrl()
  const inviteUrl = withTenantHintUrl(`${base}/reset/${rawToken}`, user.tenantId)
  const params = { club: clubName }
  // The CLI has no request, so the club's language is passed explicitly (P-16).
  const { subject, copy, from } = await renderLocalized(locale, (translate) =>
    variant === 'operator'
      ? { ...operatorInvitationCopy(translate, params), from: null }
      : {
          ...(variant === 'member' ? memberInvitationCopy : clubInvitationCopy)(translate, params),
          from: senderWithDisplayName(clubSenderName(translate, params), resolveDefaultEmailFromAddress()),
        },
  )
  try {
    await emailSender(container).send({
      to: user.email,
      ...(from ? { from } : {}),
      subject,
      // Called, not `createElement`-ed, as the platform does: the e-mail capture of test mode reads the expanded tree.
      react: InviteUserEmail({ inviteUrl, copy }),
      tenantId: scope.tenantId,
      organizationId: scope.organizationId,
    })
  } catch (error: unknown) {
    logger.error('Failed to send the club administrator invitation', { err: error, userId: user.id })
    return { expiresAt: expiresAt.toISOString(), warning: 'invite_email_failed' }
  }
  return { expiresAt: expiresAt.toISOString() }
}

export type PasswordSetupLink = {
  /** The platform's password-setup page (`/reset/{raw}`) with the tenant hint; the raw token is never stored. */
  url: string
  /** When the link stops working (the platform's invitation lifetime, 48 hours). */
  expiresAt: string
}

/**
 * A fresh password-setup link of the invited user `userId`, returned instead of mailed (personal invitation link spec
 * REQ-IL03, Q-IL04; #868): the guardian who opened a club's personal invitation link is sent on to the platform's own
 * activation page. The same row the platform's invitation and "Resend invite" write — stored only as its hash, tied
 * to the user row, valid 48 hours — and, as there, every earlier unused link of the user stops working. The caller
 * checks that the account is still invited; a user outside `scope` answers `scope_denied`. `baseUrl` is the origin
 * the guardian is on (the club's address), so the page and its cookies stay on it.
 */
export async function passwordSetupLink(
  container: AwilixContainer,
  scope: AccountScope,
  userId: string,
  baseUrl: string,
): Promise<PasswordSetupLink> {
  const em = container.resolve<EntityManager>('em').fork()
  const user = await findOneWithDecryption(
    em,
    User,
    { id: userId, tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null },
    {},
    scope,
  )
  if (!user) return foundationErrors.throw('scope_denied')
  const rawToken = generateAuthToken()
  const expiresAt = new Date(Date.now() + INVITE_TOKEN_TTL_MS)
  await em.nativeUpdate(PasswordReset, { user: user.id, usedAt: null }, { usedAt: new Date() })
  await em
    .persist(em.create(PasswordReset, { user, token: hashAuthToken(rawToken), expiresAt, createdAt: new Date() }))
    .flush()
  const base = baseUrl.replace(/\/+$/, '')
  return { url: withTenantHintUrl(`${base}/reset/${rawToken}`, user.tenantId), expiresAt: expiresAt.toISOString() }
}

/**
 * The club scope of a raw password-setup token while it would set the first password of an invited account of
 * `tenantId` (#1947): the platform's own reading of a live token (`AuthService.isPasswordResetTokenValid`: unused,
 * not expired, its user not deleted), narrowed to users of `tenantId` and to an account still without a password.
 * Null for anything else — unknown, used, expired, another tenant, an account that already has a password (an
 * ordinary reset) — so the page then shows the platform's own page and nothing about the club. Spends nothing and
 * writes nothing; the token is read only as its hash. `tenantId` comes from the request's club address or its
 * tenant hint (`passwordSetupTenant`), never authorizes anything by itself: the token is the credential.
 */
export async function invitedPasswordSetupScope(
  container: AwilixContainer,
  rawToken: string,
  tenantId: string,
  now: Date = new Date(),
): Promise<AccountScope | null> {
  if (!setupTokenShape(rawToken)) return null
  const em = container.resolve<EntityManager>('em').fork()
  const row = await em.findOne(
    PasswordReset,
    { token: hashAuthToken(rawToken), usedAt: null, expiresAt: { $gt: now }, user: { tenantId, deletedAt: null } },
    { fields: ['id', 'user'] },
  )
  if (!row) return null
  // Ids and the password hash only: no encrypted column is loaded, so no decryption is needed.
  const user = await em.findOne(
    User,
    { id: row.user.id, tenantId, deletedAt: null },
    { fields: ['id', 'tenantId', 'organizationId', 'passwordHash'] },
  )
  if (!user || user.passwordHash || !user.tenantId || !user.organizationId) return null
  return { tenantId: user.tenantId, organizationId: user.organizationId }
}

/**
 * Ends every unused password-setup link of the user `userId` in `em`'s transaction (#1054): the club withdrew the way
 * the guardian was given to set the password — a personal invitation link already started is replaced by a newer one —
 * so the 48-hour setup link started from it must stop working too. The rows carry no origin, so all unused ones of the
 * user end (as each new setup link already does); the platform's "Resend invite" or a new link starts a fresh one. A
 * user outside `scope` changes nothing. Returns how many rows ended.
 */
export async function endPasswordSetupLinks(
  em: EntityManager,
  scope: AccountScope,
  userId: string,
  now: Date = new Date(),
): Promise<number> {
  const user = await em.findOne(
    User,
    { id: userId, tenantId: scope.tenantId, organizationId: scope.organizationId },
    { fields: ['id'] },
  )
  if (!user) return 0
  return em.nativeUpdate(PasswordReset, { user: user.id, usedAt: null }, { usedAt: now })
}

/**
 * The users among `userIds` of the club's scope that hold an unused, unexpired password-setup link at `now` (the
 * platform's invitation e-mail, its "Resend invite", or a link started from a personal invitation link), for the
 * counts-only activation report (`people invitations status`, #2050). Reads ids only: no token, no encrypted column.
 */
export async function usersWithLiveSetupLink(
  em: EntityManager,
  scope: AccountScope,
  userIds: readonly string[],
  now: Date = new Date(),
): Promise<Set<string>> {
  const unique = [...new Set(userIds)]
  if (unique.length === 0) return new Set()
  const users = await em.find(
    User,
    { id: { $in: unique }, tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null },
    { fields: ['id'] },
  )
  if (users.length === 0) return new Set()
  const rows = await em.find(
    PasswordReset,
    { user: { $in: users.map((user) => user.id) }, usedAt: null, expiresAt: { $gt: now } },
    { fields: ['id', 'user'] },
  )
  return new Set(rows.map((row) => row.user.id))
}

export type UpdateAccountInput = { email?: string; password?: string; blocked?: boolean }

/**
 * Changes the login e-mail (and, for the own change, the password) and/or blocks (`isConfirmed = false`, which ends the user's sessions and refuses sign-in)
 * or unblocks the platform user through `auth.users.update`; roles and data stay. A duplicate e-mail in the tenant
 * becomes 409 `email_taken`. A new login e-mail ends every unused password-setup and password-reset link of the user
 * in the same transaction: a link stays bound to the address it was sent to.
 */
export async function updateAccount(
  ctx: CommandRuntimeContext,
  userId: string,
  input: UpdateAccountInput,
): Promise<void> {
  const commandBus = ctx.container.resolve<CommandBus>('commandBus')
  const update = (runCtx: CommandRuntimeContext) =>
    commandBus.execute('auth.users.update', {
      input: {
        id: userId,
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.password !== undefined ? { password: input.password } : {}),
        ...(input.blocked !== undefined ? { isConfirmed: !input.blocked } : {}),
      },
      ctx: runCtx,
    })
  try {
    if (input.email === undefined) {
      await update(ctx)
    } else {
      const em = ctx.transactionalEm ?? ctx.container.resolve<EntityManager>('em').fork()
      await em.transactional(async (tem) => {
        await update({ ...ctx, transactionalEm: tem })
        await tem.nativeUpdate(PasswordReset, { user: userId, usedAt: null }, { usedAt: new Date() })
      })
    }
  } catch (error: unknown) {
    if (isDuplicateEmailError(error)) return foundationErrors.throw('email_taken')
    throw error
  }
}

/**
 * Deletes the platform user through `auth.users.delete`, which removes its sessions, role links, ACL and pending
 * reset links in one transaction (people life-cycle spec *Closing an account*).
 */
export async function closeAccount(ctx: CommandRuntimeContext, userId: string): Promise<void> {
  const commandBus = ctx.container.resolve<CommandBus>('commandBus')
  await commandBus.execute('auth.users.delete', { input: { id: userId }, ctx })
}
