// `clubStartSteps.people` (club start checklist spec *Domain Vocabulary* steps 5, 8 and 10, DD-CS02, Q-CS02, Q-CS11;
// #1844): the families, coaches and first coach sign-in steps of the "Start of the club" widget, read in the club's
// own scope. The imports are `people`'s own rows; the group memberships (participants and coaches valid on the club's
// today) come through the optional `groups.directory`, the seam `usage-contributor.ts` uses: `people` never queries
// `groups_memberships`. The coaches' accounts and last sign-ins come from the foundation's account helper
// (`activeAccountSignIns`, the same `active` reading as `activeAccountUserIds`, in one query of the caller's `em`).
// The families invited step (#1936) reads the account states of the families' contacts of today's participants (their
// active guardians, or the participant without one), as the joined counter does (`families-joined.ts`, DD-FI06),
// through the foundation's `accountStates`; no e-mail is read. Only booleans leave; the rules are in
// `lib/start-steps.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { AccountState, CalendarDate, ClubStartStepsContributor } from '@vereino/core'
import { accountStates, activeAccountSignIns } from '@/modules/foundation'
import type { GroupDirectory } from '../../groups/services/group-directory'
import { Guardianship, Person, PersonImport } from '../data/entities'
import { peopleStartAnswer } from '../lib/start-steps'
import { clubToday } from './club-clock'
import { personActive } from './invitation-links'

const GROUPS_DIRECTORY = 'groups.directory'

/** The last sign-in of each coach (by person id) whose account is active; coaches without one are left out. */
async function coachSignIns(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  coachPersonIds: readonly string[],
): Promise<(Date | null)[]> {
  if (coachPersonIds.length === 0) return []
  const [coaches, activeUsers] = await Promise.all([
    em.find(
      Person,
      { ...scope, deletedAt: null, id: { $in: [...new Set(coachPersonIds)] }, userId: { $ne: null } },
      { fields: ['id', 'userId'] },
    ),
    activeAccountSignIns(em, scope),
  ])
  const signIns: (Date | null)[] = []
  for (const coach of coaches) {
    if (coach.userId && activeUsers.has(coach.userId)) signIns.push(activeUsers.get(coach.userId) ?? null)
  }
  return signIns
}

/**
 * The account state of each family contact of today's participants who has a linked account: the participant's active
 * guardians (an active guardianship today), or the participant themself without one (DD-FI06).
 */
async function familyContactStates(
  container: AwilixContainer,
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  participantIds: readonly string[],
  today: CalendarDate,
): Promise<AccountState[]> {
  const wardIds = [...new Set(participantIds)]
  if (wardIds.length === 0) return []
  const guardianships = await em.find(
    Guardianship,
    {
      ...scope,
      wardPersonId: { $in: wardIds },
      deletedAt: null,
      validFrom: { $lte: today },
      $or: [{ validTo: null }, { validTo: { $gte: today } }],
    },
    { fields: ['id', 'guardianPersonId', 'wardPersonId'] },
  )
  const persons = await em.find(
    Person,
    {
      ...scope,
      deletedAt: null,
      id: { $in: [...new Set([...wardIds, ...guardianships.map((row) => row.guardianPersonId)])] },
    },
    { fields: ['id', 'userId', 'deletedAt', 'anonymizedAt', 'leftOn'] },
  )
  const active = new Map(persons.filter((person) => personActive(person, today)).map((person) => [person.id, person]))
  // Contact person id → linked user id (null: no account), each contact once.
  const contacts = new Map<string, string | null>()
  for (const wardId of wardIds) {
    const ward = active.get(wardId)
    if (!ward) continue
    const guardians = guardianships
      .filter((row) => row.wardPersonId === wardId)
      .flatMap((row) => active.get(row.guardianPersonId) ?? [])
    for (const contact of guardians.length > 0 ? guardians : [ward]) contacts.set(contact.id, contact.userId ?? null)
  }
  const userIds = [...contacts.values()].flatMap((userId) => (userId ? [userId] : []))
  const states = await accountStates(container, scope, userIds, em)
  return userIds.flatMap((userId) => states.get(userId)?.state ?? [])
}

export function createPeopleStartStepsContributor(
  container: AwilixContainer,
): ClubStartStepsContributor<EntityManager> {
  return {
    async steps(em, scope) {
      const clubScope = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const groups = container.hasRegistration(GROUPS_DIRECTORY)
        ? container.resolve<GroupDirectory>(GROUPS_DIRECTORY)
        : null
      const committedImports = await em.count(PersonImport, { ...clubScope, deletedAt: null, status: 'committed' })
      if (!groups) {
        return peopleStartAnswer({
          committedImports,
          groupParticipants: null,
          coachSignIns: null,
          familyContactStates: null,
        })
      }
      const today = await clubToday(container, clubScope, new Date(), em)
      const [participants, coaches] = await Promise.all([
        groups.participantIdsOn(clubScope, today, em),
        groups.leaderIdsOn(clubScope, today, em),
      ])
      return peopleStartAnswer({
        committedImports,
        groupParticipants: participants.length,
        coachSignIns: await coachSignIns(em, clubScope, coaches),
        familyContactStates: await familyContactStates(container, em, clubScope, participants, today),
      })
    },
  }
}
