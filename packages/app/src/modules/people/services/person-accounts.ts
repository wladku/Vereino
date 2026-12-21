// The body of `people.persons.create_account` (foundation spec P-07, J-F01 step 2), shared by the command and the pilot
// club seed (pilot club seed spec Q-PL05, #968): the age policy with the club's `own_account_min_age`, then the platform
// account through the foundation's `createAccount` with the person's desired roles, then `people_persons.user_id`, then
// `people.person.account_created`. The invitation is the club's own e-mail (#1798): the club's name, sent as "<club> via
// Vereino" in the person's locale (`localeForPerson`), linking to the club's address. `sendInviteEmail: false` (the seed
// only; no route or command input exposes it) creates the account in the invited state without the invitation e-mail.
import { LockMode } from '@mikro-orm/core'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { emitCrudSideEffects } from '@open-mercato/shared/lib/commands/helpers'
import type { DataEngine } from '@open-mercato/shared/lib/data/engine'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { getTelemetryRuntime } from '@open-mercato/shared/lib/telemetry/runtime'
import { accountAgePolicy, type ActingRole } from '@vereino/core'
import { authorizeScoped, createAccount, localeForPerson } from '@/modules/foundation'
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
import { calendarDateInZone } from '../lib/people-rules'
import { clubSettings } from './club-clock'
import { clubOfScope } from './invitation-links'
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
  invitation: { clubName: string; locale: string; linkBase: string }
}

/**
 * The session grants that may create an account. Only the club administrator so far; the bulk invitation of a
 * coordinator's own sections (family invitations spec Q-FI01, phase 2) adds `coordinator` with the IL-D03 re-check.
 */
export type AccountCreatorGrant = 'club_admin'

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
    const authorized = await authorizeScoped(
      {
        input: createAccountSchema,
        resourceKind: RESOURCE_KIND,
        // A job context: the invitation after the accept of an application (#800).
        ...sessionOrJob(ctx, allowedKinds),
        loadTarget: (parsed, txEm, lock) => loadPersonLocked(txEm, ctx, parsed.id, lock, isJobContext(ctx)),
        resolveTarget: (_parsed, entity) => personTarget(entity as Person),
        lock: 'none',
      },
      rawInput,
      ctx,
      em,
    )
    const person = authorized.entity as Person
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
      email: authorized.parsed.email,
      name: `${person.firstName} ${person.lastName}`,
      roles: desired([]),
      actingRole: authorized.actingRole,
      invitation: {
        clubName: club.name,
        locale: localeForPerson(person, settings.defaultLocale),
        linkBase: club.baseUrl,
      },
    }
  })

  // 2. The platform account and invitation (its own transaction; the e-mail is sent after the user exists).
  const account = await createAccount(
    {
      email: prepared.email,
      roles: prepared.roles,
      name: prepared.name,
      sendInviteEmail: options.sendInviteEmail,
      invitation: prepared.invitation,
    },
    ctx,
  )

  // 3. Link the account to the person; a concurrent create that linked first leaves this user orphaned.
  const linked = await inWriteTransaction(ctx, 'people.persons.create_account.link', async (em) => {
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
    return person
  })
  if (!linked) {
    const error = new Error('[internal] the person was linked to another account while this one was created')
    logger.warn('Created an account that could not be linked to its person', {
      personId: prepared.personId,
      userId: account.userId,
    })
    getTelemetryRuntime()?.reportError(error, { module: 'people', code: 'people.account.orphan_user' })
    return peopleErrors.throw('account_exists')
  }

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
  return {
    personId: linked.id,
    tenantId: linked.tenantId,
    organizationId: linked.organizationId,
    userId: account.userId,
    ...(account.warning ? { warning: account.warning } : {}),
    actingRole: prepared.actingRole,
  }
}
