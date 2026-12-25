// `clubUsageCounts.people` (operator usage statistics spec *Proposed Solution* point 4, *Metric catalogue*, DD-US02,
// DD-US05; #1396): the rolling sign-in metrics of one club day — per role (`club_admin`, `coach`, `guardian`,
// `participant`, `any`) the active accounts and how many signed in within 7 and 30 days of the run, and the staff's
// whole days since the last sign-in. `pilot_register` resolves it with `hasRegistration` in the club's own job, in the
// club's scope. Only integers leave `people`: no id, no name, no date.
//
// The roles on the day: `club_admin` from the role assignments (`roleHolderIdsOn`); `guardian` from the guardianships
// valid on the day; `coach` (a `coach` or `assistant` membership) and `participant` (a `participant` membership, with
// the person's own account) through the optional `groups.directory` — without `groups` their keys are absent. The
// users and their last sign-ins come from the platform user (`last_login_at`) through the foundation's account helper.
//
// The adoption counts (#1951), persons counted once: `adoption.staff.total` the persons with a valid `club_admin` grant
// or a `coach`/`assistant` membership on the day (with or without an account; without `groups` the grants only),
// `adoption.staff.added` the staff of the day who were not staff the day before; `adoption.guardians_with_account.*`
// the guardians of the day with an active account / whose account was created during the day. The `.total` keys are
// rolling (only when `request.rolling`), the `.added` keys are counted for every day asked (`lib/usage-adoption.ts`).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import {
  addDays,
  countDistinct,
  countNewcomers,
  type CalendarDate,
  type ClubUsageCountsContributor,
  type UsageClubScope,
  type UsageCounts,
} from '@vereino/core'
import { accountIdsCreatedBetween, activeAccountSignIns } from '@/modules/foundation'
import type { GroupDirectory } from '../../groups/services/group-directory'
import { Guardianship, Person } from '../data/entities'
import { guardianAccountCounts } from '../lib/usage-adoption'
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

/** The staff of one day: persons with a valid `club_admin` grant or a coaching membership (`groups`), unique. */
async function staffIdsOn(
  em: EntityManager,
  scope: UsageClubScope,
  groups: GroupDirectory | null,
  day: CalendarDate,
): Promise<{ admins: string[]; coaches: string[] | null }> {
  const [admins, coaches] = await Promise.all([
    roleHolderIdsOn(em, scope, 'club_admin', day),
    groups ? groups.leaderIdsOn(scope, day, em) : Promise.resolve(null),
  ])
  return { admins, coaches }
}

export function createPeopleUsageContributor(container: AwilixContainer): ClubUsageCountsContributor<EntityManager> {
  return {
    async count(em, scope: UsageClubScope, request) {
      const { day } = request
      const clubScope = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const groups = container.hasRegistration(GROUPS_DIRECTORY)
        ? container.resolve<GroupDirectory>(GROUPS_DIRECTORY)
        : null
      const [persons, staff, staffBefore, guardianships, participants, activeUsers, createdUsers] = await Promise.all([
        em.find(Person, { ...clubScope, deletedAt: null, userId: { $ne: null } }, { fields: ['id', 'userId'] }),
        staffIdsOn(em, clubScope, groups, day),
        staffIdsOn(em, clubScope, groups, addDays(day, -1)),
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
        request.rolling && groups ? groups.participantIdsOn(clubScope, day, em) : Promise.resolve(null),
        activeAccountSignIns(em, clubScope),
        accountIdsCreatedBetween(em, clubScope, request.from, request.to),
      ])
      const personUsers = new Map<string, string>()
      for (const person of persons) if (person.userId) personUsers.set(person.id, person.userId)
      const guardianPersonIds = guardianships.map((row) => row.guardianPersonId)
      const guardians = guardianAccountCounts({
        guardianPersonIds,
        personUsers,
        activeUserIds: activeUsers,
        createdUserIds: createdUsers,
      })
      const staffToday = [...staff.admins, ...(staff.coaches ?? [])]
      const added: UsageCounts = {
        'adoption.staff.added': countNewcomers(staffToday, [...staffBefore.admins, ...(staffBefore.coaches ?? [])]),
        'adoption.guardians_with_account.added': guardians.added,
      }
      if (!request.rolling) return added
      const roleUsers: Partial<Record<UsagePersonRole, string[]>> = {
        club_admin: userIdsOf(personUsers, staff.admins),
        guardian: userIdsOf(personUsers, guardianPersonIds),
      }
      if (staff.coaches) roleUsers.coach = userIdsOf(personUsers, staff.coaches)
      if (participants) roleUsers.participant = userIdsOf(personUsers, participants)
      return {
        ...foldSignInCounts({ roleUsers, activeUsers, runAt: request.runAt, day, timeZone: request.timeZone }),
        ...added,
        'adoption.staff.total': countDistinct(staffToday),
        'adoption.guardians_with_account.total': guardians.total,
      }
    },
  }
}
