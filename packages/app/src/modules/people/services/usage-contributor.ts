// `pilotRegisterUsage.people` (operator usage statistics spec *Proposed Solution* point 4, *Metric catalogue*, DD-US02,
// DD-US05; #1396): the rolling sign-in metrics of one club day — per role (`club_admin`, `coach`, `guardian`,
// `participant`, `any`) the active accounts and how many signed in within 7 and 30 days of the run, and the staff's
// whole days since the last sign-in. `pilot_register` resolves it with `hasRegistration` in the club's own job, in the
// club's scope. Only integers leave `people`: no id, no name, no date.
//
// The roles on the day: `club_admin` from the role assignments (`roleHolderIdsOn`); `guardian` from the guardianships
// valid on the day; `coach` (a `coach` or `assistant` membership) and `participant` (a `participant` membership, with
// the person's own account) through the optional `groups.directory` — without `groups` their keys are absent. The
// users and their last sign-ins come from the platform user (`last_login_at`) through the foundation's account helper.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { PilotRegisterUsageContributor, UsageClubScope } from '@vereino/core'
import { activeAccountSignIns } from '@/modules/foundation'
import type { GroupDirectory } from '../../groups/services/group-directory'
import { Guardianship, Person } from '../data/entities'
import { foldSignInCounts, type UsagePersonRole } from '../lib/usage-signins'
import { roleHolderIdsOn } from './person-directory'

const GROUPS_DIRECTORY = 'groups.directory'

/** The user ids of the persons among `personIds` who have an account (`Person.userId`), unique. */
function userIdsOf(personUsers: ReadonlyMap<string, string>, personIds: Iterable<string>): string[] {
  const users = new Set<string>()
  for (const personId of personIds) {
    const userId = personUsers.get(personId)
    if (userId) users.add(userId)
  }
  return [...users]
}

export function createPeopleUsageContributor(container: AwilixContainer): PilotRegisterUsageContributor<EntityManager> {
  return {
    async count(em, scope: UsageClubScope, request) {
      if (!request.rolling) return {}
      const { day } = request
      const clubScope = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const groups = container.hasRegistration(GROUPS_DIRECTORY)
        ? container.resolve<GroupDirectory>(GROUPS_DIRECTORY)
        : null
      const [persons, admins, guardianships, coaches, participants, activeUsers] = await Promise.all([
        em.find(Person, { ...clubScope, deletedAt: null, userId: { $ne: null } }, { fields: ['id', 'userId'] }),
        roleHolderIdsOn(em, clubScope, 'club_admin', day),
        em.find(
          Guardianship,
          {
            ...clubScope,
            deletedAt: null,
            validFrom: { $lte: day },
            $or: [{ validTo: null }, { validTo: { $gte: day } }],
          },
          { fields: ['id', 'guardianPersonId'] },
        ),
        groups ? groups.leaderIdsOn(clubScope, day, em) : Promise.resolve(null),
        groups ? groups.participantIdsOn(clubScope, day, em) : Promise.resolve(null),
        activeAccountSignIns(em, clubScope),
      ])
      const personUsers = new Map<string, string>()
      for (const person of persons) if (person.userId) personUsers.set(person.id, person.userId)
      const roleUsers: Partial<Record<UsagePersonRole, string[]>> = {
        club_admin: userIdsOf(personUsers, admins),
        guardian: userIdsOf(
          personUsers,
          guardianships.map((row) => row.guardianPersonId),
        ),
      }
      if (coaches) roleUsers.coach = userIdsOf(personUsers, coaches)
      if (participants) roleUsers.participant = userIdsOf(personUsers, participants)
      return foldSignInCounts({ roleUsers, activeUsers, runAt: request.runAt, day, timeZone: request.timeZone })
    },
  }
}
