// `activitiesAttendanceSummary` (#1646; grant settlement spec DD-G11, Ask First approved by the owner on 2026-12-09):
// a generic read service for the sessions a club held for some groups in a date range — when each one took place, how
// long it was, who led it, its stored status and how many persons were present; with `named`, each person's mark
// (person ids only: a caller resolves names through `people.personDirectory` with its own access checks). It names no
// consumer; a caller resolves the token with `hasRegistration` (optional: absent, the caller degrades).
//
// Read only, no command import, no writes. The scope is the caller's own club (tenant and organization of the request
// or job), never taken from the query: every read is narrowed to it, so a group id of another club simply finds no
// session. A session is in range when it starts on one of the days from `from` to `to` in the club's time zone (the
// rule of the coach units report); removed sessions are left out, cancelled ones are returned with their status.
// Bounds (`lib/attendance-summary.ts`): at most 200 group ids and 400 days; above them the call throws the coded
// `CrudHttpError` 400 `attendance_summary_too_many_groups` / `attendance_summary_query_invalid`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { addCalendarDays, zonedInstant } from '@vereino/core'
import { activitiesErrors } from '../api/errors'
import { Attendance, Occurrence } from '../data/entities'
import {
  checkSummaryQuery,
  summarizeSessions,
  type AttendanceSummaryQuery,
  type AttendanceSummarySession,
  type SummaryAttendanceRow,
} from '../lib/attendance-summary'
import { clubTimeZone, type ActivitiesScope } from './directory'

/** The DI token a consumer resolves (optional, with `hasRegistration`). */
export const ACTIVITIES_ATTENDANCE_SUMMARY = 'activitiesAttendanceSummary'

export type { AttendanceSummaryQuery, AttendanceSummarySession } from '../lib/attendance-summary'

export type ActivitiesAttendanceSummary = {
  /**
   * The live sessions of `groupIds` in the caller's club that start from `from` to `to` (club-zone days, both
   * included), ordered by start; with `named: true` each session also lists `attendances`.
   */
  sessions(
    scope: ActivitiesScope,
    query: AttendanceSummaryQuery,
    em?: EntityManager,
  ): Promise<AttendanceSummarySession[]>
}

/** Attendance rows are read for this many sessions at a time, so a long range never builds one huge `IN` list. */
const ATTENDANCE_CHUNK = 1000

export function createAttendanceSummary(container: AwilixContainer): ActivitiesAttendanceSummary {
  return {
    async sessions(scope, query, em) {
      // Fail closed: a missing scope is never "every club".
      if (!scope.tenantId || !scope.organizationId) {
        throw new Error('[internal] activitiesAttendanceSummary needs the caller club scope')
      }
      const checked = checkSummaryQuery(query)
      if (!checked.ok) {
        return activitiesErrors.throw(
          checked.refusal === 'too_many_groups'
            ? 'attendance_summary_too_many_groups'
            : 'attendance_summary_query_invalid',
        )
      }
      const { groupIds, from, to, named } = checked.query
      if (groupIds.length === 0) return []
      const own = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const reader = em ?? container.resolve<EntityManager>('em').fork()
      const timeZone = await clubTimeZone(container, own, reader)
      const sessions = await reader.find(
        Occurrence,
        {
          ...own,
          groupId: { $in: groupIds },
          deletedAt: null,
          startAt: {
            $gte: zonedInstant(from, '00:00', timeZone),
            $lt: zonedInstant(addCalendarDays(to, 1), '00:00', timeZone),
          },
        },
        { fields: ['id', 'groupId', 'status', 'startAt', 'endAt', 'coachPersonId'] },
      )
      const attendances: SummaryAttendanceRow[] = []
      for (let index = 0; index < sessions.length; index += ATTENDANCE_CHUNK) {
        const ids = sessions.slice(index, index + ATTENDANCE_CHUNK).map((session) => session.id)
        const rows = await reader.find(
          Attendance,
          { ...own, occurrenceId: { $in: ids }, deletedAt: null, actual: { $ne: null } },
          { fields: ['occurrenceId', 'personId', 'actual'] },
        )
        for (const row of rows) {
          attendances.push({ occurrenceId: row.occurrenceId, personId: row.personId, actual: row.actual ?? null })
        }
      }
      return summarizeSessions(
        sessions.map((session) => ({
          id: session.id,
          groupId: session.groupId,
          status: session.status,
          startAt: session.startAt,
          endAt: session.endAt,
          coachPersonId: session.coachPersonId ?? null,
        })),
        attendances,
        timeZone,
        named,
      )
    },
  }
}
