// `clubUsageCounts.activities` (operator usage statistics spec *Proposed Solution* point 4, *Metric catalogue*,
// DD-US02; #1396): the event metrics of one club day that `activities` owns, which `pilot_register`'s daily club job
// reads with `hasRegistration` in the club's scope. Only integers leave `activities`: no id, no name.
//
// - `sessions.held`: sessions starting during the club day (`start_at`: a moved session counts on its new day) with
//   status `planned` or `done`, not deleted;
// - `sessions.attendance_recorded`: of those, the ones with status `done` (the coach closed the list) at the run;
// - `sessions.cancelled`: sessions starting during the club day with status `cancelled`, not deleted;
// - `attendance.family_declarations`: declarations made during the club day by a member (`app`) or through a
//   declaration link (`link`), never by staff (`staff`);
// - `club_events.created`: club events created during the club day, not deleted;
// - `adoption.sessions.total` (rolling, #1951): sessions starting before the end of the club day with status
//   `planned` or `done`, not deleted.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { ClubUsageCountsContributor, UsageCounts } from '@vereino/core'
import { Attendance, ClubEvent, Occurrence } from '../data/entities'

export const activitiesUsageContributor: ClubUsageCountsContributor<EntityManager> = {
  async count(em, scope, request) {
    const clubScope = { tenantId: scope.tenantId, organizationId: scope.organizationId }
    const createdOnDay = { $gte: request.from, $lt: request.to }
    const sessionsOfDay = { ...clubScope, startAt: createdOnDay, deletedAt: null }
    const held = await em.count(Occurrence, { ...sessionsOfDay, status: { $in: ['planned', 'done'] } })
    const recorded = await em.count(Occurrence, { ...sessionsOfDay, status: 'done' })
    const cancelled = await em.count(Occurrence, { ...sessionsOfDay, status: 'cancelled' })
    const declarations = await em.count(Attendance, {
      ...clubScope,
      deletedAt: null,
      declaredAt: createdOnDay,
      source: { $ne: 'staff' },
    })
    const clubEvents = await em.count(ClubEvent, { ...clubScope, deletedAt: null, createdAt: createdOnDay })
    const counts: UsageCounts = {
      'sessions.held': held,
      'sessions.attendance_recorded': recorded,
      'sessions.cancelled': cancelled,
      'attendance.family_declarations': declarations,
      'club_events.created': clubEvents,
    }
    if (request.rolling) {
      counts['adoption.sessions.total'] = await em.count(Occurrence, {
        ...clubScope,
        startAt: { $lt: request.to },
        deletedAt: null,
        status: { $in: ['planned', 'done'] },
      })
    }
    return counts
  },
}
