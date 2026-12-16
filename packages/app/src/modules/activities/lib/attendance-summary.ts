// The sessions and attendance of groups in a date range (#1646; grant settlement spec DD-G11): the pure part of the
// generic DI read service `activitiesAttendanceSummary` (`services/attendance-summary.ts`). It checks the query's
// bounds, and turns the sessions and attendance rows the service read into the answer: per session its club-zone day
// and start time, its calendar length, who led it, its stored status and the number of persons recorded present.
// Framework-free; the service keeps the scope, the club's time zone and the reads.
import { calendarDateInZone, calendarDaysBetween, isCalendarDate, type CalendarDate } from '@vereino/core'
import { wallTimeInZone, type OccurrenceStatus } from './activities-rules'
import { presentCount, type SheetActual } from './attendance-sheet'

/** The most group ids one call may name. */
export const ATTENDANCE_SUMMARY_MAX_GROUPS = 200

/** The longest range one call may cover, in days, both ends included. */
export const ATTENDANCE_SUMMARY_MAX_DAYS = 400

export type AttendanceSummaryQuery = {
  groupIds: readonly string[]
  /** The first club-zone day, `YYYY-MM-DD`. */
  from: CalendarDate
  /** The last club-zone day, `YYYY-MM-DD` (included). */
  to: CalendarDate
  /** Adds each session's per-person list (person ids and marks only). */
  named?: boolean
}

/** Why a query is refused: more than 200 group ids, or a malformed or too long range or group id. */
export type AttendanceSummaryRefusal = 'too_many_groups' | 'query_invalid'

export type CheckedSummaryQuery = { groupIds: string[]; from: CalendarDate; to: CalendarDate; named: boolean }

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The query with its group ids de-duplicated, or why it is refused: at most 200 distinct group ids (uuids), `from` and
 * `to` real calendar dates with `from <= to` and at most 400 days from the first to the last one, both included.
 */
export function checkSummaryQuery(
  query: AttendanceSummaryQuery,
): { ok: true; query: CheckedSummaryQuery } | { ok: false; refusal: AttendanceSummaryRefusal } {
  const raw: unknown = query.groupIds
  if (!Array.isArray(raw)) return { ok: false, refusal: 'query_invalid' }
  const groupIds: string[] = [...new Set<string>(query.groupIds)]
  if (groupIds.length > ATTENDANCE_SUMMARY_MAX_GROUPS) return { ok: false, refusal: 'too_many_groups' }
  if (groupIds.some((id) => typeof id !== 'string' || !UUID_PATTERN.test(id))) {
    return { ok: false, refusal: 'query_invalid' }
  }
  const { from, to } = query
  if (!isCalendarDate(from) || !isCalendarDate(to) || from > to) return { ok: false, refusal: 'query_invalid' }
  if (calendarDaysBetween(from, to) + 1 > ATTENDANCE_SUMMARY_MAX_DAYS) return { ok: false, refusal: 'query_invalid' }
  return { ok: true, query: { groupIds, from, to, named: query.named === true } }
}

/** The calendar length of a session in whole minutes (`end_at − start_at`, rounded; never negative). */
export function sessionLengthMinutes(startAt: Date, endAt: Date): number {
  return Math.max(0, Math.round((endAt.getTime() - startAt.getTime()) / 60_000))
}

/**
 * The coaches who led a session as `activities` records it: the session's coach (`coach_person_id`, the coach after
 * any substitution — the person the coach units report counts the session for); none for a session without a coach.
 */
export function leadCoachPersonIds(coachPersonId: string | null | undefined): string[] {
  return coachPersonId ? [coachPersonId] : []
}

/** A session as the service read it. */
export type SummarySessionRow = {
  id: string
  groupId: string
  status: OccurrenceStatus
  startAt: Date
  endAt: Date
  coachPersonId: string | null
}

/** An attendance row as the service read it: the coach's mark, null until the session is checked off. */
export type SummaryAttendanceRow = { occurrenceId: string; personId: string; actual: SheetActual | null }

export type AttendanceSummaryPerson = { personId: string; status: SheetActual }

export type AttendanceSummarySession = {
  id: string
  groupId: string
  /** The club-zone day the session starts on, `YYYY-MM-DD`. */
  date: CalendarDate
  /** The club-zone time the session starts at, `HH:mm`. */
  startTime: string
  lengthMinutes: number
  /** As stored: `planned`, `done` or `cancelled`; the caller decides what counts. */
  status: OccurrenceStatus
  leadCoachPersonIds: string[]
  /** The persons the coach marked `present` or `late` (the rule of the attendance list's "{n} present"). */
  attendanceCount: number
  /** Only for a `named` query: each person with a coach's mark, by person id. */
  attendances?: AttendanceSummaryPerson[]
}

/**
 * The answer for the read sessions, ordered by start then id: each session with its club-zone day and start time,
 * length, lead coaches and present count; with `named`, the persons with a coach's mark and their mark.
 */
export function summarizeSessions(
  sessions: readonly SummarySessionRow[],
  attendances: readonly SummaryAttendanceRow[],
  timeZone: string,
  named: boolean,
): AttendanceSummarySession[] {
  const bySession = new Map<string, SummaryAttendanceRow[]>()
  for (const row of attendances) {
    const list = bySession.get(row.occurrenceId)
    if (list) list.push(row)
    else bySession.set(row.occurrenceId, [row])
  }
  const ordered = [...sessions].sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || a.id.localeCompare(b.id))
  return ordered.map((session) => {
    const rows = bySession.get(session.id) ?? []
    const summary: AttendanceSummarySession = {
      id: session.id,
      groupId: session.groupId,
      date: calendarDateInZone(session.startAt, timeZone),
      startTime: wallTimeInZone(session.startAt, timeZone).slice(0, 5),
      lengthMinutes: sessionLengthMinutes(session.startAt, session.endAt),
      status: session.status,
      leadCoachPersonIds: leadCoachPersonIds(session.coachPersonId),
      attendanceCount: presentCount(rows),
    }
    if (named) {
      summary.attendances = rows
        .flatMap((row) => (row.actual ? [{ personId: row.personId, status: row.actual }] : []))
        .sort((a, b) => a.personId.localeCompare(b.personId))
    }
    return summary
  })
}
