// `clubStartSteps.activities` (club start checklist spec *Domain Vocabulary* step 4a, DD-CS02; #2096): the training
// schedule step of the "Start of the club" widget, read in the club's own scope. The active groups come from
// `groups.directory` (never `groups`' tables), the club's today from `club_core`'s settings (`clubClock`), the series
// from `activities`' own rows. Only a boolean leaves; the rule is `activitiesStartAnswer` in `lib/start-steps.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { ClubStartStepsContributor } from '@vereino/core'
import { Activity } from '../data/entities'
import { activitiesStartAnswer } from '../lib/start-steps'
import { clubClock, listGroupsInSections } from './directory'

export function createActivitiesStartStepsContributor(
  container: AwilixContainer,
): ClubStartStepsContributor<EntityManager> {
  return {
    async steps(em, scope) {
      const clubScope = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const [{ today }, groups] = await Promise.all([
        clubClock(container, clubScope, new Date(), em),
        listGroupsInSections(container, clubScope, null, em),
      ])
      const activeGroupIds = groups.filter((group) => group.isActive).map((group) => group.id)
      if (activeGroupIds.length === 0) return activitiesStartAnswer({ activeGroupIds, plannedSeriesGroupIds: [] })
      const series = await em.find(
        Activity,
        {
          ...clubScope,
          groupId: { $in: activeGroupIds },
          recurrenceRule: { $ne: null },
          isActive: true,
          deletedAt: null,
          $or: [{ endsOn: null }, { endsOn: { $gte: today } }],
        },
        { fields: ['id', 'groupId'] },
      )
      return activitiesStartAnswer({ activeGroupIds, plannedSeriesGroupIds: series.map((row) => row.groupId) })
    },
  }
}
