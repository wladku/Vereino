// `activities.plannedSessionCount` (course fees spec DD-CF04, *Domain Vocabulary* → Sessions in term; Q-CF11 approved
// by the owner on #1456, 2026-12-12; #1489): the number of planned, not cancelled sessions of one group in an
// inclusive window of club-zone dates — the generated sessions plus, for each live active series of the group, the
// dates its rule still has after `generated_until` (the generator fills only the 16-week horizon, a course term may
// run past it). `payments` reads it for the sessions of a course term and the sessions a late joiner has left.
// Read only, in the caller's scope; 0 for an unknown group.
import type { EntityManager } from '@mikro-orm/postgresql'
import { addCalendarDays, type CalendarDate } from '@vereino/core'
import { Activity, Occurrence } from '../data/entities'
import { seriesDatesAfterGenerated } from '../lib/activities-rules'
import { activityRule } from './series'

export const ACTIVITIES_PLANNED_SESSION_COUNT = 'activities.plannedSessionCount'

export type PlannedSessionCountScope = { tenantId: string; organizationId: string }

export type PlannedSessionCount = {
  count(
    scope: PlannedSessionCountScope,
    query: { groupId: string; from: CalendarDate; to: CalendarDate },
    em: EntityManager,
  ): Promise<number>
}

export const plannedSessionCount: PlannedSessionCount = {
  async count(scope, { groupId, from, to }, em) {
    if (from > to) return 0
    const generated = await em.count(Occurrence, {
      ...scope,
      groupId,
      deletedAt: null,
      status: { $ne: 'cancelled' },
      occurrenceDate: { $gte: from, $lte: to },
    })
    const series = await em.find(
      Activity,
      { ...scope, groupId, deletedAt: null, isActive: true, recurrenceRule: { $ne: null } },
      { fields: ['id', 'recurrenceRule', 'startsOn', 'endsOn', 'generatedUntil'] },
    )
    let expanded = 0
    for (const activity of series) {
      const rule = await activityRule(activity)
      if (!rule) continue
      expanded += seriesDatesAfterGenerated(
        rule,
        {
          startsOn: activity.startsOn,
          endsOn: activity.endsOn ?? null,
          generatedFrom: activity.generatedUntil ? addCalendarDays(activity.generatedUntil, 1) : null,
        },
        { from, to },
      ).length
    }
    return generated + expanded
  },
}
