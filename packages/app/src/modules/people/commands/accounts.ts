// `people.persons.create_account` (foundation spec P-07, J-F01 step 2; club spec *Account*; TEST-F04). The club
// administrator creates the account of a person: the age policy with the club's `own_account_min_age`, then the
// platform account and invitation through the foundation's `createAccount` with the person's desired roles, then
// `people_persons.user_id`, then `people.person.account_created`.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { emitCrudSideEffects } from '@open-mercato/shared/lib/commands/helpers'
import { isCrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import type { DataEngine } from '@open-mercato/shared/lib/data/engine'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { LockMode } from '@mikro-orm/core'
import type { ActingRole } from '@vereino/core'
import {
  accountView,
  assertLinkRequestOrigin,
  authorizeScoped,
  closeAccount,
  foundationErrors,
  localeForPerson,
  scopeContract,
  sendMemberInvitation,
  trustedScopeOf,
  updateAccount,
  type AccountView,
  type TargetLock,
} from '@/modules/foundation'
import { peopleErrors } from '../api/errors'
import { DepartureRequest, Person } from '../data/entities'
import { personAccountSchema, selfDeleteAccountSchema, updateAccountSchema } from '../data/validators'
import { emitPeopleEvent } from '../events'
import { erasureRequested, isAccountDeletePhrase } from '../lib/account-deletion'
import { mayFileDepartureRequest, requesterKind } from '../lib/departure-rules'
import { invitationLinkValidDays, shareActingRole, shareReach } from '../lib/invitation-links'
import { calendarDateInZone } from '../lib/people-rules'
import { accountDeletionBlockers } from '../services/account-deletion'
import { assertAccountWithoutPurpose, assertNotLastClubAdmin } from '../services/account-guards'
import { clubSettings } from '../services/club-clock'
import {
  clubOfScope,
  invitationLinkUrl,
  issueInvitationLink,
  personActive,
  shareSubjectOf,
} from '../services/invitation-links'
import { inWriteTransaction, loadPersonLocked, personEvents, personIndexer, personTarget } from './shared'

const RESOURCE_KIND = 'people.person'

import { createPersonAccount, type CreateAccountCommandResult } from '../services/person-accounts'

export type { CreateAccountCommandResult }

/**
 * Not undoable: the platform user exists and the club's invitation e-mail was sent; withdrawing access is the platform's
 * own, separately audited user deactivation, not a reversal of this command.
 */
const createAccountCommand: CommandHandler<Record<string, unknown>, CreateAccountCommandResult> = {
  id: 'people.persons.create_account',
  isUndoable: false,
  async execute(rawInput, ctx) {
    // One account of `people.invitations.bulk_invite` (the route strips `bulk`): a coordinator may create it too, for
    // a guardian of the own sections only, re-checked against IL-D03 (family invitations spec Q-FI01; #1847).
    const allowedKinds = rawInput?.bulk === true ? (['club_admin', 'coordinator'] as const) : (['club_admin'] as const)
    return createPersonAccount(rawInput, ctx, { sendInviteEmail: true, allowedKinds })
  },
  async buildLog({ input, result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('people.audit.persons.create_account', 'Create an account for a person'),
      resourceKind: RESOURCE_KIND,
      resourceId: result.personId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      relatedResourceKind: 'auth.user',
      relatedResourceId: result.userId,
      context: {
        actingRole: result.actingRole,
        inviteEmailFailed: result.warning === 'invite_email_failed',
        // One of a bulk invitation (family invitations spec; #1846).
        ...(input?.bulk === true ? { bulk: true } : {}),
      },
      // No redo input: the raw input holds the login e-mail (#1664).
      replayable: false,
    }
  },
}

registerCommand(createAccountCommand)

// People life-cycle spec phase L1 (REQ-L01, REQ-L02, DD-L01; #303): the re-send, the login e-mail and block, and the
// closing of an account. Each is gated by `people.accounts.manage` on its route and by the `club_admin` grant here,
// and reaches the platform only through the foundation's account helpers.

type AccountTarget = {
  personId: string
  tenantId: string
  organizationId: string
  userId: string
  account: AccountView
  actingRole: ActingRole
}

/** The person under its row lock, in the caller's scope with the `club_admin` grant, and its account (404 without). */
async function authorizeAccountTarget(
  rawInput: Record<string, unknown>,
  ctx: CommandRuntimeContext,
  em: EntityManager,
  options: { schema: typeof personAccountSchema | typeof updateAccountSchema; lock: 'updated_at' | 'none' },
) {
  const authorized = await authorizeScoped(
    {
      input: options.schema,
      resourceKind: RESOURCE_KIND,
      allowedKinds: ['club_admin'],
      loadTarget: (parsed, txEm, lock) => loadPersonLocked(txEm, ctx, parsed.id, lock),
      resolveTarget: (_parsed, entity) => personTarget(entity as Person),
      lock: options.lock,
    },
    rawInput,
    ctx,
    em,
  )
  const person = authorized.entity as Person
  const scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
  const account = await accountView(ctx.container, scope, person.userId, em)
  if (!person.userId || account.state === 'none') return peopleErrors.throw('account_not_found')
  const target: AccountTarget = {
    personId: person.id,
    ...scope,
    userId: person.userId,
    account,
    actingRole: authorized.actingRole,
  }
  return { target, person, parsed: authorized.parsed }
}

/** Today in the club's time zone, read on the caller's transaction (#836). */
async function clubToday(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
) {
  const settings = await clubSettings(
    ctx.container,
    { tenantId: scope.tenantId, organizationId: scope.organizationId },
    em,
  )
  return calendarDateInZone(new Date(), settings.timezone)
}

/** The locale of the invitation sent again (AC-F11, #584): the person's, else the club default, else `en`. */
async function invitationLocale(
  ctx: CommandRuntimeContext,
  scope: { tenantId: string; organizationId: string },
  person: Person,
) {
  const settings = await clubSettings(ctx.container, { tenantId: scope.tenantId, organizationId: scope.organizationId })
  return localeForPerson(person, settings.defaultLocale)
}

/**
 * The new login e-mail is already saved when the invitation follows it, so a request host the link check refuses
 * (403 `origin_rejected`, #1329) leaves only the e-mail warning, as a failed send does.
 */
function originRejectedAsWarning(error: unknown): { warning: 'invite_email_failed' } {
  if (isCrudHttpError(error) && error.body.code === 'origin_rejected') return { warning: 'invite_email_failed' }
  throw error
}

/**
 * A fresh 7-day personal invitation link of the account's person in `em`'s transaction (`issueInvitationLink`; earlier
 * links of the person stop working, REQ-IL05), or null when the person is no longer active (the link page would refuse
 * the link).
 */
async function issueAccountInvitationLink(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  target: AccountTarget,
  person: Pick<Person, 'deletedAt' | 'anonymizedAt' | 'leftOn'>,
) {
  const scope = { tenantId: target.tenantId, organizationId: target.organizationId }
  if (!personActive(person, await clubToday(ctx, em, scope))) return null
  return issueInvitationLink(ctx.container, em, scope, {
    personId: target.personId,
    userId: target.userId,
    createdByUserId: ctx.auth?.sub ?? null,
  })
}

/** The club's invitation e-mail with the personal link `rawToken`, in the person's locale (#1872, #1897). */
async function sendPersonalInvitation(
  ctx: CommandRuntimeContext,
  club: { name: string; baseUrl: string },
  target: AccountTarget,
  person: Person,
  rawToken: string,
) {
  return sendMemberInvitation(ctx.container, target, target.userId, {
    kind: 'again',
    clubName: club.name,
    locale: await invitationLocale(ctx, target, person),
    inviteUrl: invitationLinkUrl(club.baseUrl, rawToken),
    validDays: invitationLinkValidDays(),
  })
}

/**
 * The invitation that follows an invited account's new login e-mail (#1897): the request's host is checked first (403
 * `origin_rejected`, #1329, before any link is made), then the same personal link and club e-mail as
 * `people.persons.resend_invitation`. A person no longer active gets no e-mail (null).
 */
async function invitationAfterEmailChange(ctx: CommandRuntimeContext, target: AccountTarget, person: Person) {
  const club = await clubOfScope(ctx.container, { tenantId: target.tenantId, organizationId: target.organizationId })
  await assertLinkRequestOrigin(ctx.request, club.baseUrl)
  const link = await inWriteTransaction(ctx, 'people.persons.update_account.invitation', (em) =>
    issueAccountInvitationLink(ctx, em, target, person),
  )
  if (!link) return null
  return sendPersonalInvitation(ctx, club, target, person, link.rawToken)
}

export type ResendInvitationCommandResult = {
  personId: string
  tenantId: string
  organizationId: string
  userId: string
  sentAt: string
  warning?: 'invite_email_failed'
  actingRole: ActingRole
}

/**
 * `people.persons.resend_invitation`: only while the account is `invited` (409 `invitation_not_pending` otherwise) and
 * the person is still active (404 `account_not_found`, as the link page would refuse the link). Sends the club's
 * invitation again (#1872): a fresh 7-day personal invitation link (`issueInvitationLink`, the E53 reminder's link,
 * DD-FI10; earlier links of the person stop working, REQ-IL05) in the club's own e-mail, in the person's locale, on the
 * club's address — never the platform's 60-minute reset link. The request's host is checked first (403
 * `origin_rejected`, #1329), so a refused one makes no link. Not undoable: the e-mail is sent. The per-account and
 * per-administrator limits are applied by the route.
 */
const resendInvitationCommand: CommandHandler<Record<string, unknown>, ResendInvitationCommandResult> = {
  id: 'people.persons.resend_invitation',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const scope = trustedScopeOf(ctx)
    if (!scope) return foundationErrors.throw('scope_denied')
    const club = await clubOfScope(ctx.container, scope)
    await assertLinkRequestOrigin(ctx.request, club.baseUrl)
    const { target, person, rawToken } = await inWriteTransaction(
      ctx,
      'people.persons.resend_invitation.check',
      async (em) => {
        const authorized = await authorizeAccountTarget(rawInput, ctx, em, {
          schema: personAccountSchema,
          lock: 'none',
        })
        const { target: found } = authorized
        if (found.account.state !== 'invited') return peopleErrors.throw('invitation_not_pending')
        const link = await issueAccountInvitationLink(ctx, em, found, authorized.person)
        if (!link) return peopleErrors.throw('account_not_found')
        return { ...authorized, rawToken: link.rawToken }
      },
    )
    const sent = await sendPersonalInvitation(ctx, club, target, person, rawToken)
    return {
      personId: target.personId,
      tenantId: target.tenantId,
      organizationId: target.organizationId,
      userId: target.userId,
      sentAt: sent.sentAt,
      ...(sent.warning ? { warning: sent.warning } : {}),
      actingRole: target.actingRole,
    }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('people.audit.persons.resend_invitation', 'Send the invitation again'),
      resourceKind: RESOURCE_KIND,
      resourceId: result.personId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      relatedResourceKind: 'auth.user',
      relatedResourceId: result.userId,
      context: { actingRole: result.actingRole, inviteEmailFailed: result.warning === 'invite_email_failed' },
    }
  },
}

// Personal invitation link spec REQ-IL01, REQ-IL02, REQ-IL05, IL-D03, IL-D04 (#868): a staff member takes a personal
// invitation link of a person whose account is still invited, to copy or show as a QR code.

export type ShareInvitationCommandResult = {
  personId: string
  tenantId: string
  organizationId: string
  userId: string
  /** The link on the club's address; the raw token in it is never logged, audited or stored. */
  url: string
  expiresAt: string
  actingRole: ActingRole
}

/**
 * `people.persons.share_invitation`: the club administrator for any person of the club; a coach for an active guardian
 * of a child in a group they coach; a coordinator for one of a child in a section they coordinate (IL-D03), and only
 * when everything the account reaches is in their reach (`shareActingRole` on `shareSubjectOf`). A person
 * outside the caller's reach, gone or without an account answers 404 like an unknown id (IL-D04, D-034); an account
 * that is no longer invited 409 `invitation_not_pending`. Issues a link valid 7 days and revokes the person's earlier
 * links in the same transaction (REQ-IL05). The route applies the re-send limits first (IL-D02). Not undoable: the
 * link was handed over; a newer link replaces it.
 */
const shareInvitationCommand: CommandHandler<Record<string, unknown>, ShareInvitationCommandResult> = {
  id: 'people.persons.share_invitation',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const { id } = personAccountSchema.parse(rawInput)
    const scope = trustedScopeOf(ctx)
    const actorUserId = ctx.auth?.sub
    if (!scope || !actorUserId) return foundationErrors.throw('scope_denied')
    const issued = await inWriteTransaction(ctx, 'people.persons.share_invitation', async (em) => {
      const person = await em.findOne(
        Person,
        { id, ...scope, deletedAt: null },
        { fields: ['id', 'userId', 'deletedAt', 'anonymizedAt', 'leftOn'] },
      )
      const today = calendarDateInZone(new Date(), (await clubSettings(ctx.container, scope, em)).timezone)
      if (!person || !personActive(person, today)) return peopleErrors.throw('account_not_found')
      const reach = shareReach(await scopeContract.resolve(ctx, { em }))
      const subject =
        reach.kind === 'families'
          ? await shareSubjectOf(ctx.container, em, scope, person.id, today)
          : { wards: [], ownGroups: [], hasStaffRole: false }
      const actingRole = shareActingRole(reach, subject)
      if (!actingRole || !person.userId) return peopleErrors.throw('account_not_found')
      const account = await accountView(ctx.container, scope, person.userId, em)
      if (account.state === 'none') return peopleErrors.throw('account_not_found')
      if (account.state !== 'invited') return peopleErrors.throw('invitation_not_pending')
      const link = await issueInvitationLink(ctx.container, em, scope, {
        personId: person.id,
        userId: person.userId,
        createdByUserId: actorUserId,
      })
      return { ...link, userId: person.userId, actingRole }
    })
    const club = await clubOfScope(ctx.container, scope)
    return {
      personId: id,
      ...scope,
      userId: issued.userId,
      url: invitationLinkUrl(club.baseUrl, issued.rawToken),
      expiresAt: issued.expiresAt.toISOString(),
      actingRole: issued.actingRole,
    }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('people.audit.persons.share_invitation', 'Share the invitation link'),
      resourceKind: RESOURCE_KIND,
      resourceId: result.personId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      relatedResourceKind: 'auth.user',
      relatedResourceId: result.userId,
      // Never the URL or the token (spec *Security*).
      context: { actingRole: result.actingRole, expiresAt: result.expiresAt },
    }
  },
}

export type UpdateAccountCommandResult = {
  personId: string
  tenantId: string
  organizationId: string
  userId: string
  account: AccountView
  updatedAt: string
  emailChanged: boolean
  blocked?: boolean
  warning?: 'invite_email_failed'
  actingRole: ActingRole
}

/**
 * `people.persons.update_account`: a new login e-mail (409 `email_taken`; the contact e-mail follows only when it
 * equalled the old login; an invited account gets the club's invitation again at the new address with a fresh 7-day
 * personal link, as `people.persons.resend_invitation`, #1897) and/or the block flag (the
 * club's last active administrator cannot be blocked, 422 `last_club_admin`). The person's version is checked (409)
 * and advanced. Not undoable through this command: the reverse change is another update.
 */
const updateAccountCommand: CommandHandler<Record<string, unknown>, UpdateAccountCommandResult> = {
  id: 'people.persons.update_account',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const prepared = await inWriteTransaction(ctx, 'people.persons.update_account.check', async (em) => {
      const { target, person, parsed } = await authorizeAccountTarget(rawInput, ctx, em, {
        schema: updateAccountSchema,
        lock: 'updated_at',
      })
      const input = parsed as { email?: string; blocked?: boolean }
      if (input.blocked === true && target.account.state !== 'blocked') {
        await assertNotLastClubAdmin(em, ctx.container, target, target.personId, await clubToday(ctx, em, target))
      }
      const oldLogin = target.account.email?.trim().toLowerCase() ?? null
      const newLogin = input.email?.trim()
      const emailChanged = newLogin !== undefined && newLogin.toLowerCase() !== oldLogin
      const contactFollows = emailChanged && (person.email?.trim().toLowerCase() ?? null) === oldLogin
      return {
        target,
        email: emailChanged ? newLogin : undefined,
        blocked: input.blocked,
        contactFollows,
      }
    })
    const { target } = prepared

    await updateAccount(ctx, target.userId, { email: prepared.email, blocked: prepared.blocked })

    const updated = await inWriteTransaction(ctx, 'people.persons.update_account.person', async (em) => {
      const person = await findOneWithDecryption(
        em,
        Person,
        { id: target.personId, tenantId: target.tenantId, organizationId: target.organizationId, deletedAt: null },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
        { tenantId: target.tenantId, organizationId: target.organizationId },
      )
      if (!person) return peopleErrors.throw('account_not_found')
      if (prepared.contactFollows && prepared.email) person.email = prepared.email
      person.updatedAt = new Date()
      return person
    })

    // An invited account follows its new address at once (J-L01 step 3) with the club's personal invitation link
    // (#1897); a failed e-mail or a refused request host is a warning only.
    const resent =
      prepared.email && target.account.state === 'invited' && prepared.blocked !== true
        ? await invitationAfterEmailChange(ctx, target, updated).catch(originRejectedAsWarning)
        : null
    const account = await accountView(ctx.container, target, target.userId)

    await emitCrudSideEffects({
      dataEngine: ctx.container.resolve<DataEngine>('dataEngine'),
      action: 'updated',
      entity: updated,
      identifiers: { id: updated.id, tenantId: updated.tenantId, organizationId: updated.organizationId },
      events: personEvents,
      indexer: personIndexer,
    })
    await emitPeopleEvent(
      'people.person.account_updated',
      { id: updated.id, tenantId: updated.tenantId, organizationId: updated.organizationId, userId: target.userId },
      { persistent: true, tenantId: updated.tenantId, organizationId: updated.organizationId },
    )
    return {
      personId: target.personId,
      tenantId: target.tenantId,
      organizationId: target.organizationId,
      userId: target.userId,
      account,
      updatedAt: updated.updatedAt.toISOString(),
      emailChanged: prepared.email !== undefined,
      ...(prepared.blocked !== undefined ? { blocked: prepared.blocked } : {}),
      ...(resent?.warning ? { warning: resent.warning } : {}),
      actingRole: target.actingRole,
    }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('people.audit.persons.update_account', "Change a person's account"),
      resourceKind: RESOURCE_KIND,
      resourceId: result.personId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      relatedResourceKind: 'auth.user',
      relatedResourceId: result.userId,
      context: {
        actingRole: result.actingRole,
        emailChanged: result.emailChanged,
        ...(result.blocked !== undefined ? { blocked: result.blocked } : {}),
        inviteEmailFailed: result.warning === 'invite_email_failed',
      },
      // No redo input: the raw input holds the new login e-mail (#1664).
      replayable: false,
    }
  },
}

/**
 * The deletion steps `people.persons.close_account` and `people.accounts.self_delete` share (Google Play spec DD-GP06,
 * #1192): the platform user deleted through `auth.users.delete` (sessions, API tokens, role links, ACL and reset links;
 * the `auth.user.deleted` subscribers delete the identity links and, with `web_push`, the push subscriptions), then
 * in `label`'s transaction `user_id` cleared on the person, which stays with the club. `inTransaction` runs further
 * writes of the caller in that same transaction. Emits the person's update and `people.person.account_closed`.
 */
async function deleteLoginAndUnlink<T>(
  ctx: CommandRuntimeContext,
  target: { personId: string; tenantId: string; organizationId: string; userId: string },
  label: string,
  inTransaction?: (em: EntityManager, person: Person) => Promise<T>,
): Promise<T | undefined> {
  await closeAccount(ctx, target.userId)

  const unlinked = await inWriteTransaction(ctx, label, async (em) => {
    const person = await findOneWithDecryption(
      em,
      Person,
      { id: target.personId, tenantId: target.tenantId, organizationId: target.organizationId, deletedAt: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
      { tenantId: target.tenantId, organizationId: target.organizationId },
    )
    if (!person) return null
    if (person.userId === target.userId) person.userId = null
    person.updatedAt = new Date()
    const extra = inTransaction ? await inTransaction(em, person) : undefined
    return { person, extra }
  })
  if (unlinked) {
    await emitCrudSideEffects({
      dataEngine: ctx.container.resolve<DataEngine>('dataEngine'),
      action: 'updated',
      entity: unlinked.person,
      identifiers: {
        id: unlinked.person.id,
        tenantId: unlinked.person.tenantId,
        organizationId: unlinked.person.organizationId,
      },
      events: personEvents,
      indexer: personIndexer,
    })
  }
  await emitPeopleEvent(
    'people.person.account_closed',
    { id: target.personId, tenantId: target.tenantId, organizationId: target.organizationId, userId: target.userId },
    { persistent: true, tenantId: target.tenantId, organizationId: target.organizationId },
  )
  return unlinked?.extra
}

export type CloseAccountCommandResult = {
  personId: string
  tenantId: string
  organizationId: string
  userId: string
  actingRole: ActingRole
}

/**
 * `people.persons.close_account`: deletes the platform user (`auth.users.delete`) and clears `user_id`. Refused for
 * the club's last active administrator (422 `last_club_admin`) and while an active role, guardianship or membership
 * remains (409 `account_has_purpose`). Not undoable: the platform user, its sessions and links are gone.
 */
const closeAccountCommand: CommandHandler<Record<string, unknown>, CloseAccountCommandResult> = {
  id: 'people.persons.close_account',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const target = await inWriteTransaction(ctx, 'people.persons.close_account.check', async (em) => {
      const { target } = await authorizeAccountTarget(rawInput, ctx, em, { schema: personAccountSchema, lock: 'none' })
      const today = await clubToday(ctx, em, target)
      await assertNotLastClubAdmin(em, ctx.container, target, target.personId, today)
      await assertAccountWithoutPurpose(em, ctx.container, target, target.personId, today)
      return target
    })

    await deleteLoginAndUnlink(ctx, target, 'people.persons.close_account.unlink')
    return {
      personId: target.personId,
      tenantId: target.tenantId,
      organizationId: target.organizationId,
      userId: target.userId,
      actingRole: target.actingRole,
    }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('people.audit.persons.close_account', "Close a person's account"),
      resourceKind: RESOURCE_KIND,
      resourceId: result.personId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      relatedResourceKind: 'auth.user',
      relatedResourceId: result.userId,
      context: { actingRole: result.actingRole },
    }
  },
}

// Google Play spec DD-GP06, REQ-GP06, J-GP03 (E40-S03, #1192): "Delete account" — a member closes their own login in
// this club. Unlike `close_account` there is no purpose check (a guardian keeps a guardianship), so the person, the
// guardianships, the role history, attendance and payments stay with the club; with the tick an adult files a
// departure request with erasure, which the club decides (DD-L06).

export type SelfDeleteAccountCommandResult = {
  personId: string
  tenantId: string
  organizationId: string
  userId: string
  /** The departure request the tick filed (a new one), or the open request it marked for erasure; null without. */
  erasureBatchId: string | null
  erasureRequestCreated: boolean
  minor: boolean
  actingRole: ActingRole
}

/** The person linked to the session's user, row-locked; 404 `person_not_linked` without one. */
async function loadOwnPersonLocked(em: EntityManager, ctx: CommandRuntimeContext, lock: TargetLock): Promise<Person> {
  const scope = trustedScopeOf(ctx)
  const userId = ctx.auth?.sub
  const person =
    scope && userId ? await findOneWithDecryption(em, Person, { userId, ...scope, deletedAt: null }, lock, scope) : null
  if (!person) return peopleErrors.throw('person_not_linked')
  return person
}

/**
 * The erasure request of a deletion, in the unlink's transaction: an open request of the person gets "also delete the
 * data" (one open request per subject), otherwise a new one is filed (`requester_kind = self`).
 */
async function fileErasureRequest(em: EntityManager, person: Person): Promise<{ batchId: string; created: boolean }> {
  const scope = { tenantId: person.tenantId, organizationId: person.organizationId }
  const open = await em.findOne(DepartureRequest, {
    ...scope,
    subjectPersonId: person.id,
    status: 'open',
    deletedAt: null,
  })
  if (open) {
    open.erasureRequested = true
    open.updatedAt = new Date()
    return { batchId: open.batchId, created: false }
  }
  const batchId = randomUUID()
  em.persist(
    em.create(DepartureRequest, {
      id: randomUUID(),
      ...scope,
      batchId,
      subjectPersonId: person.id,
      requestedByPersonId: person.id,
      requesterKind: requesterKind(person.id, person.id),
      requestedLastDay: null,
      erasureRequested: true,
      note: null,
    }),
  )
  return { batchId, created: true }
}

/**
 * `people.accounts.self_delete`: the session's own person and user only (no id in the input). The typed phrase first
 * (400 `account_delete_confirm`), then every blocker in one read: the club's last active administrator (422
 * `last_club_admin`), cash of a cash handover held (409 `account_delete_blocked` with `blockers`); only then the login
 * is deleted, and the erasure request (adults, when ticked) is filed with the unlink, so a refused deletion files
 * nothing. Not undoable: a deleted login cannot be restored; the club can invite the person again.
 */
const selfDeleteAccountCommand: CommandHandler<Record<string, unknown>, SelfDeleteAccountCommandResult> = {
  id: 'people.accounts.self_delete',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const input = selfDeleteAccountSchema.parse(rawInput)
    if (!isAccountDeletePhrase(input.confirm)) return peopleErrors.throw('account_delete_confirm', { field: 'confirm' })
    const userId = ctx.auth?.sub
    if (!userId) return foundationErrors.throw('scope_denied')
    const target = await inWriteTransaction(ctx, 'people.accounts.self_delete.check', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: selfDeleteAccountSchema,
          resourceKind: RESOURCE_KIND,
          allowedKinds: ['self'],
          loadTarget: (_parsed, txEm, lock) => loadOwnPersonLocked(txEm, ctx, lock),
          resolveTarget: (_parsed, entity) => personTarget(entity as Person),
          lock: 'none',
        },
        rawInput,
        ctx,
        em,
      )
      const person = authorized.entity as Person
      const scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
      const today = await clubToday(ctx, em, scope)
      const blockers = await accountDeletionBlockers(em, ctx.container, scope, person.id, today)
      if (blockers.includes('last_club_admin')) return peopleErrors.throw('last_club_admin')
      if (blockers.length > 0) return peopleErrors.throw('account_delete_blocked', { blockers })
      const adult = mayFileDepartureRequest(person.birthDate, today)
      return {
        personId: person.id,
        ...scope,
        userId,
        adult,
        erasure: erasureRequested(input.requestErasure, adult),
        actingRole: authorized.actingRole,
      }
    })

    const filed = await deleteLoginAndUnlink(ctx, target, 'people.accounts.self_delete.unlink', (em, person) =>
      target.erasure ? fileErasureRequest(em, person) : Promise.resolve(null),
    )

    await emitPeopleEvent(
      'people.account.self_deleted',
      // `id` is this deletion's own id: the notices are keyed by it (a person invited again may delete again).
      { id: randomUUID(), tenantId: target.tenantId, organizationId: target.organizationId, personId: target.personId },
      { persistent: true, tenantId: target.tenantId, organizationId: target.organizationId },
    )
    if (filed?.created) {
      await emitPeopleEvent(
        'people.departure_request.created',
        {
          id: filed.batchId,
          tenantId: target.tenantId,
          organizationId: target.organizationId,
          batchId: filed.batchId,
          subjectPersonIds: [target.personId],
        },
        { persistent: true, tenantId: target.tenantId, organizationId: target.organizationId },
      )
    }
    return {
      personId: target.personId,
      tenantId: target.tenantId,
      organizationId: target.organizationId,
      userId: target.userId,
      erasureBatchId: filed?.batchId ?? null,
      erasureRequestCreated: filed?.created ?? false,
      minor: !target.adult,
      actingRole: target.actingRole,
    }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('people.audit.accounts.self_delete', 'Delete own account'),
      resourceKind: RESOURCE_KIND,
      resourceId: result.personId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      relatedResourceKind: 'auth.user',
      relatedResourceId: result.userId,
      context: {
        actingRole: result.actingRole,
        minor: result.minor,
        erasureBatchId: result.erasureBatchId,
        erasureRequestCreated: result.erasureRequestCreated,
      },
    }
  },
}

registerCommand(resendInvitationCommand)
registerCommand(shareInvitationCommand)
registerCommand(updateAccountCommand)
registerCommand(closeAccountCommand)
registerCommand(selfDeleteAccountCommand)
