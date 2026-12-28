// The body of `people.persons.create_account` (foundation spec P-07, J-F01 step 2), shared by the command and the pilot
// club seed (pilot club seed spec Q-PL05, #968): the age policy with the club's `own_account_min_age`, then the platform
// account through the foundation's `createAccount` with the person's desired roles, then `people_persons.user_id`, then
// `people.person.account_created`. The invitation is the club's own e-mail (#1798): the club's name, sent as "<club> via
// Vereino" in the person's locale (`localeForPerson`), with a fresh 7-day personal invitation link on the club's address
// (`issueInvitationLink`, issued with the link to the person; #2049), the same link as the re-send (#1872) and the
// reminder (DD-FI10). `sendInviteEmail: false` (the seed only; no route or command input exposes it) creates the account
// in the invited state without the invitation e-mail or link.
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { emitCrudSideEffects } from '@open-mercato/shared/lib/commands/helpers'
import type { DataEngine } from '@open-mercato/shared/lib/data/engine'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { getTelemetryRuntime } from '@open-mercato/shared/lib/telemetry/runtime'
import { accountAgePolicy, hasKind, type ActingRole } from '@vereino/core'
import {
  authorizeScoped,
  createAccount,
  foundationErrors,
  localeForPerson,
  scopeContract,
  sendMemberInvitation,
  trustedScopeOf,
} from '@/modules/foundation'
import { peopleErrors } from '../api/errors'
import {
  inWriteTransaction,
  isJobContext,
  loadPersonLocked,
  personEvents,
  personIndexer,
  personTarget,
  sessionOrJob,
} from '../commands/shared'
import { Person } from '../data/entities'
import { createAccountSchema } from '../data/validators'
import { emitPeopleEvent } from '../events'
import { bulkReach } from '../lib/bulk-invitations'
import { invitationLinkValidDays, shareActingRole } from '../lib/invitation-links'
import { calendarDateInZone } from '../lib/people-rules'
import { clubSettings } from './club-clock'
import { clubOfScope, invitationLinkUrl, issueInvitationLink, personActive, shareSubjectOf } from './invitation-links'
import { desiredRolesForPerson } from './role-sync'

const logger = createLogger('people').child({ component: 'create-account' })

const RESOURCE_KIND = 'people.person'

export type CreateAccountCommandResult = {
  personId: string
  tenantId: string
  organizationId: string
  userId: string
  warning?: 'invite_email_failed'
  actingRole: ActingRole
}

type PreparedAccount = {
  personId: string
  tenantId: string
  organizationId: string
  email: string
  name: string
  roles: string[]
  actingRole: ActingRole
  invitation: { clubName: string; locale: string; baseUrl: string }
}

/**
 * The session grants that may create an account: the club administrator, and — for the bulk invitation of the own
 * sections only (family invitations spec Q-FI01, phase 2; #1847) — a coordinator, re-checked against IL-D03.
 */
export type AccountCreatorGrant = 'club_admin' | 'coordinator'

type AuthorizedCreate = {
  person: Person
  email: string
  tenantId: string
  organizationId: string
  actingRole: ActingRole
}

/**
 * A coordinator's check (Q-FI01, IL-D03): the person, row-locked in the session's club, must be an active guardian
 * whose account would reach only the coordinated sections (`shareActingRole` on `shareSubjectOf` with the
 * coordinator's sections only, `bulkReach`): every active ward in a live group of those sections, no staff role, no own
 * membership. Anyone else answers 404 like an unknown id (IL-D04, D-034). The grant itself never matches a person
 * target, so `authorizeScoped` cannot decide this.
 */
async function authorizeCoordinator(
  rawInput: Record<string, unknown>,
  ctx: CommandRuntimeContext,
  em: EntityManager,
): Promise<AuthorizedCreate> {
  const parsed = createAccountSchema.parse(rawInput)
  const trusted = trustedScopeOf(ctx)
  if (!trusted) return foundationErrors.throw('scope_denied')
  const reach = bulkReach(await scopeContract.resolve(ctx, { em }))
  if (reach.kind !== 'families') return foundationErrors.throw('scope_denied')
  const person = await loadPersonLocked(em, ctx, parsed.id, { lockMode: LockMode.PESSIMISTIC_WRITE })
  const settings = await clubSettings(ctx.container, trusted, em)
  const today = calendarDateInZone(new Date(), settings.timezone)
  if (!person || person.organizationId !== trusted.organizationId || !personActive(person, today)) {
    return peopleErrors.throw('person_not_found')
  }
  const actingRole = shareActingRole(reach, await shareSubjectOf(ctx.container, em, trusted, person.id, today))
  if (actingRole !== 'coordinator') return peopleErrors.throw('person_not_found')
  return { person, email: parsed.email, ...trusted, actingRole }
}

/** Whether the session acts as a coordinator here: the grant is allowed, and the caller is no club administrator. */
async function actsAsCoordinator(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  allowedKinds: readonly AccountCreatorGrant[],
): Promise<boolean> {
  if (isJobContext(ctx) || !allowedKinds.includes('coordinator')) return false
  const scope = await scopeContract.resolve(ctx, { em })
  return !hasKind(scope, 'club_admin') && hasKind(scope, 'coordinator')
}

/**
 * Creates the account of a person (`{ id, email }`) as the command `people.persons.create_account` does. `allowedKinds`
 * names the session grants that may (default the club administrator; a job context always runs as `system_job`).
 */
export async function createPersonAccount(
  rawInput: Record<string, unknown>,
  ctx: CommandRuntimeContext,
  options: { sendInviteEmail: boolean; allowedKinds?: readonly AccountCreatorGrant[] },
): Promise<CreateAccountCommandResult> {
  const allowedKinds = options.allowedKinds ?? (['club_admin'] as const)
  // 1. Scope, the existing-account check and the age policy, under the person's row lock; nothing is written.
  const prepared = await inWriteTransaction<PreparedAccount>(ctx, 'people.persons.create_account.check', async (em) => {
    const authorized: AuthorizedCreate = (await actsAsCoordinator(ctx, em, allowedKinds))
      ? await authorizeCoordinator(rawInput, ctx, em)
      : await authorizeScoped(
          {
            input: createAccountSchema,
            resourceKind: RESOURCE_KIND,
            // A job context: the invitation after the accept of an application (#800).
            ...sessionOrJob(
              ctx,
              allowedKinds.filter((kind) => kind === 'club_admin'),
            ),
            loadTarget: (parsed, txEm, lock) => loadPersonLocked(txEm, ctx, parsed.id, lock, isJobContext(ctx)),
            resolveTarget: (_parsed, entity) => personTarget(entity as Person),
            lock: 'none',
          },
          rawInput,
          ctx,
          em,
        ).then((result) => ({
          person: result.entity as Person,
          email: result.parsed.email,
          tenantId: result.tenantId,
          organizationId: result.organizationId,
          actingRole: result.actingRole,
        }))
    const { person } = authorized
    const scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
    if (person.userId) await peopleErrors.throw('account_exists')
    if (!person.birthDate) return peopleErrors.throw('account_birth_date_required')
    const settings = await clubSettings(ctx.container, scope, em)
    const today = calendarDateInZone(new Date(), settings.timezone)
    const threshold = settings.ownAccountMinAge
    if (accountAgePolicy({ birthDate: person.birthDate, threshold, today }) === 'below_threshold') {
      await peopleErrors.throw('account_age_below_threshold', { threshold })
    }
    const desired = await desiredRolesForPerson(em, person, scope, today, ctx.container)
    const club = await clubOfScope(ctx.container, scope, em)
    return {
      personId: person.id,
      ...scope,
      email: authorized.email,
      name: `${person.firstName} ${person.lastName}`,
      roles: desired([]),
      actingRole: authorized.actingRole,
      invitation: {
        clubName: club.name,
        locale: localeForPerson(person, settings.defaultLocale),
        baseUrl: club.baseUrl,
      },
    }
  })

  // 2. The platform account in the invited state (its own transaction; it sends no e-mail).
  const account = await createAccount({ email: prepared.email, roles: prepared.roles, name: prepared.name }, ctx)

  // 3. Link the account to the person and issue the person's personal invitation link in the same transaction (#2049;
  // earlier links of the person stop working, REQ-IL05); a concurrent create that linked first leaves this user
  // orphaned.
  const linkedWithToken = await inWriteTransaction(ctx, 'people.persons.create_account.link', async (em) => {
    const person = await findOneWithDecryption(
      em,
      Person,
      {
        id: prepared.personId,
        tenantId: prepared.tenantId,
        organizationId: prepared.organizationId,
        deletedAt: null,
      },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
      { tenantId: prepared.tenantId, organizationId: prepared.organizationId },
    )
    if (!person || person.userId) return null
    person.userId = account.userId
    if (!person.email) person.email = prepared.email
    person.updatedAt = new Date()
    if (!options.sendInviteEmail) return { person, rawToken: null }
    await em.flush()
    const link = await issueInvitationLink(
      ctx.container,
      em,
      { tenantId: prepared.tenantId, organizationId: prepared.organizationId },
      {
        personId: person.id,
        userId: account.userId,
        createdByUserId: isJobContext(ctx) ? null : (ctx.auth?.sub ?? null),
      },
    )
    return { person, rawToken: link.rawToken }
  })
  if (!linkedWithToken) {
    const error = new Error('[internal] the person was linked to another account while this one was created')
    logger.warn('Created an account that could not be linked to its person', {
      personId: prepared.personId,
      userId: account.userId,
    })
    getTelemetryRuntime()?.reportError(error, { module: 'people', code: 'people.account.orphan_user' })
    return peopleErrors.throw('account_exists')
  }
  const { person: linked, rawToken } = linkedWithToken

  await emitCrudSideEffects({
    dataEngine: ctx.container.resolve<DataEngine>('dataEngine'),
    action: 'updated',
    entity: linked,
    identifiers: { id: linked.id, tenantId: linked.tenantId, organizationId: linked.organizationId },
    events: personEvents,
    indexer: personIndexer,
  })
  await emitPeopleEvent(
    'people.person.account_created',
    { id: linked.id, tenantId: linked.tenantId, organizationId: linked.organizationId, userId: account.userId },
    { persistent: true, tenantId: linked.tenantId, organizationId: linked.organizationId },
  )
  // 4. The club's invitation with the 7-day personal link, after the commit: a failed e-mail leaves the account, the
  // link and the `invite_email_failed` warning ("Send the invitation again" stays available).
  const sent = rawToken
    ? await sendMemberInvitation(ctx.container, prepared, account.userId, {
        kind: 'first',
        clubName: prepared.invitation.clubName,
        locale: prepared.invitation.locale,
        inviteUrl: invitationLinkUrl(prepared.invitation.baseUrl, rawToken),
        validDays: invitationLinkValidDays(),
      })
    : null
  return {
    personId: linked.id,
    tenantId: linked.tenantId,
    organizationId: linked.organizationId,
    userId: account.userId,
    ...(sent?.warning ? { warning: sent.warning } : {}),
    actingRole: prepared.actingRole,
  }
}
