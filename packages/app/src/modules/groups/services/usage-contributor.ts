// `clubUsageCounts.groups` (#1951; the usage counts of #1396): the adoption counts of one club day that `groups` owns,
// read by the usage statistics with `hasRegistration` in the club's own job, in the club's scope. Only integers leave
// `groups`: no id, no name. Persons are counted once.
//
// - `adoption.participants.total` (rolling): persons with a live `participant` membership valid on the day;
// - `adoption.participants.added`: persons whose first live `participant` membership starts on the day;
// - `adoption.groups.total` (rolling): groups not deleted, created before the end of the day;
// - `adoption.groups.added`: groups not deleted, created during the day.
import type { EntityManager } from '@mikro-orm/postgresql'
import { countNewcomers, type ClubUsageCountsContributor, type UsageCounts } from '@vereino/core'
import { Group, GroupMembership } from '../data/entities'
import { participantIdsOn } from './group-directory'

export const groupsUsageContributor: ClubUsageCountsContributor<EntityManager> = {
  async count(em, scope, request) {
    const clubScope = { tenantId: scope.tenantId, organizationId: scope.organizationId }
    const participantRows = { ...clubScope, deletedAt: null, role: 'participant' as const }
    const starting = await em.find(
      GroupMembership,
      { ...participantRows, validFrom: request.day },
      { fields: ['id', 'personId'] },
    )
    const startingIds = [...new Set(starting.map((row) => row.personId))]
    const earlier = startingIds.length
      ? await em.find(
          GroupMembership,
          { ...participantRows, personId: { $in: startingIds }, validFrom: { $lt: request.day } },
          { fields: ['id', 'personId'] },
        )
      : []
    const counts: UsageCounts = {
      'adoption.participants.added': countNewcomers(
        startingIds,
        earlier.map((row) => row.personId),
      ),
      'adoption.groups.added': await em.count(Group, {
        ...clubScope,
        deletedAt: null,
        createdAt: { $gte: request.from, $lt: request.to },
      }),
    }
    if (!request.rolling) return counts
    counts['adoption.participants.total'] = (await participantIdsOn(em, clubScope, request.day)).length
    counts['adoption.groups.total'] = await em.count(Group, {
      ...clubScope,
      deletedAt: null,
      createdAt: { $lt: request.to },
    })
    return counts
  },
}
