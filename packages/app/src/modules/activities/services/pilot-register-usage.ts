// `pilotRegisterUsage.activities` (operator usage statistics spec *Metric catalogue*, DD-US02; #1400): the session,
// attendance and club event counts of one club day, read in the club's own scope for `pilot_register`'s daily usage
// step (resolved there with `hasRegistration`). Counts only: no id, no name leaves `activities`.
//
// - `sessions.held`: sessions starting on the day, `planned` or `done` (not cancelled, not deleted);
// - `sessions.attendance_recorded`: of those, the `done` ones (the coach closed the list) at the run;
// - `sessions.cancelled`: sessions starting on the day with status `cancelled`;
// - `attendance.family_declarations`: declarations (`yes` / `no`) whose latest declaration was made that day by a
//   member (`app`) or through a declaration link (`link`), never by staff (`staff`);
// - `club_events.created`: club events created that day, not deleted.
import type { EntityManager } from '@mikro-orm/postgresql'
import { usageDayBounds, type PilotRegisterUsageContributor } from '@vereino/core'
import { Attendance, ClubEvent, Occurrence } from '../data/entities'
import { FAMILY_DECLARATION_SOURCES } from '../lib/policy'

export const ACTIVITIES_PILOT_REGISTER_USAGE = 'pilotRegisterUsage.activities' as const

export const activitiesUsage: PilotRegisterUsageContributor<EntityManager> = {
  async count(em, scope, request) {
    const { from, to } = usageDayBounds(request.day, request.timeZone)
    const live = { tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null }
    const onDay = { $gte: from, $lt: to }
    const [held, recorded, cancelled, declarations, events] = await Promise.all([
      em.count(Occurrence, { ...live, startAt: onDay, status: { $in: ['planned', 'done'] } }),
      em.count(Occurrence, { ...live, startAt: onDay, status: 'done' }),
      em.count(Occurrence, { ...live, startAt: onDay, status: 'cancelled' }),
      em.count(Attendance, {
        ...live,
        declaredAt: onDay,
        declared: { $in: ['yes', 'no'] },
        source: { $in: [...FAMILY_DECLARATION_SOURCES] },
      }),
      em.count(ClubEvent, { ...live, createdAt: onDay }),
    ])
    return {
      'sessions.held': held,
      'sessions.attendance_recorded': recorded,
      'sessions.cancelled': cancelled,
      'attendance.family_declarations': declarations,
      'club_events.created': events,
    }
  },
}
