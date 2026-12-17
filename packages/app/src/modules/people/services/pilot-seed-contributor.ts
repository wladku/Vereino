// `club_core.pilotSeed.people` (pilot club seed spec PL-REQ-05, PL-REQ-06, PL-D04, PL-D05, Q-PL05; #968): the fictional
// persons of a pilot club, their guardianships with consents, the coach roles, and the two test accounts in the invited
// state without the invitation e-mail. Persons and guardianships go through the job-allowed commands
// (`people.persons.create`, `people.guardianships.create`), which run their own transactions, so a key the ledger
// misses after a crash is adopted by its natural key (the person's `external_id` `pilot:<key>`, the guardian and ward
// pair, the user with the test e-mail in the club's tenant) instead of created again. The coach role needs a signed-in
// administrator, so it is written directly, without events; the role sync the events would start runs explicitly
// once both test accounts exist. The lifts demo (#1686) records the `join_lifts` consent of the fictional families who
// drive or ask on the demo match (`lifts:consent:<person>`), never the test parent's; the refresh facts list the
// guardians who joined lifts.
import type { EntityManager } from '@mikro-orm/postgresql'
import { User } from '@open-mercato/core/modules/auth/data/entities'
import { emailHashLookupValues } from '@open-mercato/core/modules/auth/lib/emailHash'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { findOneWithDecryption, findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import {
  jobCommandContext,
  type PilotRefreshFacts,
  type PilotSeedContributor,
  type PilotSeedContext,
  type PilotSeedScope,
} from '@/modules/foundation'
import { Guardianship, Person, RoleAssignment } from '../data/entities'
import { personExternalId } from '../encryption'
import { createPersonAccount } from './person-accounts'
import { syncPersonRoles } from './role-sync'

const MODULE = 'people'

/** The external id of a seeded person: unique in the club (`people_persons_org_external_id_hash_unique`). */
export function pilotExternalId(key: string): string {
  return `pilot:${key}`
}

async function execute<T>(ctx: PilotSeedContext, commandId: string, input: Record<string, unknown>): Promise<T> {
  const commandBus = ctx.container.resolve<CommandBus>('commandBus')
  const { result } = await commandBus.execute<Record<string, unknown>, T>(commandId, {
    input,
    ctx: jobCommandContext(ctx.container, ctx.scope),
  })
  return result
}

async function personByExternalId(em: EntityManager, ctx: PilotSeedContext, key: string): Promise<string | null> {
  const person = await em.findOne(
    Person,
    { ...ctx.scope, deletedAt: null, externalIdHash: { $in: personExternalId.lookup(pilotExternalId(key)) } },
    { fields: ['id'] },
  )
  return person?.id ?? null
}

/** The user with `email` in the club's tenant, linked to `personId` if the person has no account yet. */
async function adoptUser(em: EntityManager, ctx: PilotSeedContext, email: string, personId: string) {
  const user = await findOneWithDecryption(
    em,
    User,
    { emailHash: { $in: emailHashLookupValues(email) }, tenantId: ctx.scope.tenantId, deletedAt: null },
    {},
    { tenantId: null, organizationId: null },
  )
  if (!user) return null
  const person = await em.findOneOrFail(Person, { id: personId, ...ctx.scope, deletedAt: null })
  if (!person.userId) {
    person.userId = user.id
    person.updatedAt = new Date()
    await em.flush()
  }
  return user.id
}

/** A last name of a test person: it ends with "(test)" (pilot club refresh spec PF-REQ-04; #1608). */
export function isTestLastName(lastName: string | null | undefined): boolean {
  return (lastName ?? '').trim().toLowerCase().endsWith('(test)')
}

/**
 * Refresh facts (pilot club refresh spec *Proposed Solution* 3.1, PF-REQ-04; #1608): among the found groups' coaches
 * the test coaches (last name ending with "(test)", matched after decryption: the name is encrypted at rest), the
 * guardian who declares for each participant (the main payer first), every guardian of each participant (the
 * participants of a refreshed thread, phase 2), and the wards of every guardian with a platform
 * account (the test parent's), whose children the refresh picks last.
 */
async function refreshFacts(em: EntityManager, scope: PilotSeedScope, facts: PilotRefreshFacts): Promise<void> {
  const coachIds = [...new Set(facts.groups.flatMap((group) => group.coachIds))]
  if (coachIds.length > 0) {
    const coaches = await findWithDecryption(
      em,
      Person,
      { ...scope, id: { $in: coachIds }, deletedAt: null },
      { orderBy: { createdAt: 'asc', id: 'asc' } },
      scope,
    )
    // A test coach with an account first: that is the one a pilot coach signs in as.
    facts.testCoachIds = coaches
      .filter((person) => isTestLastName(person.lastName))
      .sort((a, b) => Number(Boolean(b.userId)) - Number(Boolean(a.userId)))
      .map((person) => person.id)
  }
  const participantIds = [
    ...new Set(facts.groups.flatMap((group) => group.participants.map((member) => member.personId))),
  ]
  if (participantIds.length === 0) return
  const anchor = facts.anchorDate
  const guardianships = (
    await em.find(
      Guardianship,
      { ...scope, wardPersonId: { $in: participantIds }, deletedAt: null },
      { orderBy: { isPrimaryPayer: 'desc', validFrom: 'asc', id: 'asc' } },
    )
  ).filter((row) => row.validFrom <= anchor && (!row.validTo || row.validTo >= anchor))
  const guardianOf: Record<string, string> = {}
  const guardiansOf: Record<string, string[]> = {}
  for (const row of guardianships) {
    guardianOf[row.wardPersonId] ??= row.guardianPersonId
    const list = (guardiansOf[row.wardPersonId] ??= [])
    if (!list.includes(row.guardianPersonId)) list.push(row.guardianPersonId)
  }
  facts.guardianOf = guardianOf
  facts.guardiansOf = guardiansOf
  const guardianIds = [...new Set(guardianships.map((row) => row.guardianPersonId))]
  if (guardianIds.length > 0) {
    const joined = await em.find(
      Person,
      { ...scope, id: { $in: guardianIds }, joinLiftsAt: { $ne: null }, deletedAt: null },
      { fields: ['id'] },
    )
    facts.liftsJoinedIds = joined.map((person) => person.id)
  }
  const withAccount = guardianIds.length
    ? await em.find(
        Person,
        { ...scope, id: { $in: guardianIds }, userId: { $ne: null }, deletedAt: null },
        { fields: ['id'] },
      )
    : []
  const accountIds = new Set(withAccount.map((person) => person.id))
  facts.testParentWardIds = [
    ...new Set(guardianships.filter((row) => accountIds.has(row.guardianPersonId)).map((row) => row.wardPersonId)),
  ]
}

export const peoplePilotSeedContributor: PilotSeedContributor = {
  module: MODULE,
  refreshFacts: (ctx, facts) => refreshFacts(ctx.container.resolve<EntityManager>('em').fork(), ctx.scope, facts),
  steps: [
    {
      name: 'people.persons',
      async apply(em, ctx, plan, ledger) {
        for (const person of plan.persons) {
          await ledger.ensure(
            em,
            { key: person.key, module: MODULE, entity: 'Person' },
            async () => {
              const result = await execute<{ person: { id: string } }>(ctx, 'people.persons.create', {
                firstName: person.firstName,
                lastName: person.lastName,
                birthDate: person.birthDate,
                ...(person.email ? { email: person.email } : {}),
                externalId: pilotExternalId(person.key),
              })
              return result.person.id
            },
            () => personByExternalId(em, ctx, person.key),
          )
        }
        for (const guardianship of plan.guardianships) {
          const guardianPersonId = ledger.requireId(guardianship.guardianKey)
          const wardPersonId = ledger.requireId(guardianship.childKey)
          await ledger.ensure(
            em,
            { key: guardianship.key, module: MODULE, entity: 'Guardianship' },
            async () => {
              const consents = Object.fromEntries(plan.grantedConsents.map((kind) => [kind, true]))
              const result = await execute<{ guardianship: { id: string } }>(ctx, 'people.guardianships.create', {
                guardianPersonId,
                wardPersonId,
                relation: 'parent',
                isPrimaryPayer: guardianship.mainPayer,
                consents,
                validFrom: plan.validFrom,
              })
              return result.guardianship.id
            },
            async () =>
              (await em.findOne(Guardianship, { ...ctx.scope, guardianPersonId, wardPersonId, deletedAt: null }))?.id ??
              null,
          )
        }
        // The lifts demo's families join lifts (#1686): a fictional person's consent, as the guardianships' consents.
        for (const consent of plan.lifts?.consents ?? []) {
          await ledger.ensure(em, { key: consent.key, module: MODULE, entity: 'PersonConsent' }, async () => {
            const person = await em.findOneOrFail(Person, {
              ...ctx.scope,
              id: ledger.requireId(consent.personKey),
              deletedAt: null,
            })
            if (!person.joinLiftsAt) {
              person.joinLiftsAt = new Date()
              person.updatedAt = new Date()
              await em.flush()
            }
            return person.id
          })
        }
        for (const role of plan.coachRoles) {
          await ledger.ensure(em, { key: role.key, module: MODULE, entity: 'RoleAssignment' }, async () => {
            const assignment = em.create(RoleAssignment, {
              ...ctx.scope,
              personId: ledger.requireId(role.personKey),
              role: 'coach',
              validFrom: plan.validFrom,
            })
            await em.persist(assignment).flush()
            return assignment.id
          })
        }
      },
    },
    {
      name: 'people.accounts',
      async apply(em, ctx, plan, ledger) {
        for (const account of plan.accounts) {
          const personId = ledger.requireId(account.personKey)
          await ledger.ensure(
            em,
            { key: account.key, module: MODULE, entity: 'User' },
            async () => {
              const result = await createPersonAccount(
                { id: personId, email: account.email },
                jobCommandContext(ctx.container, ctx.scope),
                {
                  sendInviteEmail: false,
                },
              )
              return result.userId
            },
            () => adoptUser(em, ctx, account.email, personId),
          )
        }
        // The platform roles of both test persons, as the role-sync subscribers would set them after the memberships,
        // guardianships and roles written above.
        for (const account of plan.accounts) {
          await syncPersonRoles(ctx.container, ctx.scope, ledger.requireId(account.personKey))
        }
      },
    },
  ],
}
