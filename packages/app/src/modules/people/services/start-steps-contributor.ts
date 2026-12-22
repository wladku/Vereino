// `clubStartSteps.people` (club start checklist spec *Domain Vocabulary* steps 5, 8 and 10, DD-CS02, Q-CS02, Q-CS11;
// #1844): the families, coaches and first coach sign-in steps of the "Start of the club" widget, read in the club's
// own scope. The imports are `people`'s own rows; the group memberships (participants and coaches valid on the club's
// today) come through the optional `groups.directory`, the seam `usage-contributor.ts` uses: `people` never queries
// `groups_memberships`. The coaches' accounts and last sign-ins come from the foundation's account helper
// (`activeAccountSignIns`, the same `active` reading as `activeAccountUserIds`, in one query of the caller's `em`).
// Only booleans leave; the rules are in `lib/start-steps.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { ClubStartStepsContributor } from '@vereino/core'
import { activeAccountSignIns } from '@/modules/foundation'
import type { GroupDirectory } from '../../groups/services/group-directory'
import { Person, PersonImport } from '../data/entities'
import { peopleStartAnswer } from '../lib/start-steps'
import { clubToday } from './club-clock'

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
      if (!groups) return peopleStartAnswer({ committedImports, groupParticipants: null, coachSignIns: null })
      const today = await clubToday(container, clubScope, new Date(), em)
      const [participants, coaches] = await Promise.all([
        groups.participantIdsOn(clubScope, today, em),
        groups.leaderIdsOn(clubScope, today, em),
      ])
      return peopleStartAnswer({
        committedImports,
        groupParticipants: participants.length,
        coachSignIns: await coachSignIns(em, clubScope, coaches),
      })
    },
  }
}
