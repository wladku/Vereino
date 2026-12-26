// Outline coverage of a group's sessions (season plan and inspection pack spec *Architecture* → computation rules,
// phase 1; #2026). A session is covered by its own outline (a session copy, `occurrence_id` = the session), else by
// the series outline of its recurring activity (`activity_id` set, `occurrence_id` null), labelled "from the series".
// A cancelled session counts neither as covered nor as missing and is listed apart. Months and weeks are calendar
// windows in the club's time zone: a session's `occurrenceDate` is already its club-calendar day, so the windows are
// plain `YYYY-MM-DD` ranges and a daylight-saving change inside a month moves no session out of it.

/** A calendar month, `YYYY-MM`. */
export type CalendarMonth = string

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

export function isCalendarMonth(value: unknown): value is CalendarMonth {
  return typeof value === 'string' && MONTH_PATTERN.test(value)
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function utcDay(date: string): Date {
  const match = DATE_PATTERN.exec(date)
  if (!match) throw new RangeError(`[internal] not a calendar date: ${date}`)
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
}

function dayString(day: Date): string {
  return `${String(day.getUTCFullYear())}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`
}

/** The month a club-calendar day (`YYYY-MM-DD`) belongs to. */
export function monthOf(date: string): CalendarMonth {
  return dayString(utcDay(date)).slice(0, 7)
}

/** The first and the last day (inclusive) of a calendar month. */
export function monthRange(month: CalendarMonth): { from: string; to: string } {
  const match = MONTH_PATTERN.exec(month)
  if (!match) throw new RangeError(`[internal] not a calendar month: ${month}`)
  const year = Number(match[1])
  const index = Number(match[2]) - 1
  const last = new Date(Date.UTC(year, index + 1, 0))
  return { from: `${match[1]}-${match[2]}-01`, to: dayString(last) }
}

/** The month `offset` months after `month` (negative for earlier months). */
export function shiftMonth(month: CalendarMonth, offset: number): CalendarMonth {
  const { from } = monthRange(month)
  const day = utcDay(from)
  return dayString(new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + offset, 1))).slice(0, 7)
}

/** The Monday of the week (Monday to Sunday) that holds `date`. */
export function weekStartOf(date: string): string {
  const day = utcDay(date)
  const sinceMonday = (day.getUTCDay() + 6) % 7
  return dayString(new Date(day.getTime() - sinceMonday * 86_400_000))
}

/** The Monday and the Sunday (inclusive) of the week that holds `date`. */
export function weekRange(date: string): { from: string; to: string } {
  const from = weekStartOf(date)
  return { from, to: dayString(new Date(utcDay(from).getTime() + 6 * 86_400_000)) }
}

/** A session as the coverage reads it. */
export type CoverageSession = {
  id: string
  activityId: string
  status: string
  startAt: string
}

/** An outline that may cover a session: its id and topic. */
export type CoverageOutline = { id: string; topic: string }

export type CoverageSource = 'session' | 'series'

export type CoveredRow<TSession extends CoverageSession> = {
  session: TSession
  outline: (CoverageOutline & { source: CoverageSource }) | null
}

export type CoverageCounts = {
  /** The sessions that are not cancelled. */
  sessions: number
  /** Of those, the ones with an outline (own or from the series). */
  covered: number
  /** Of those, the ones without an outline. */
  missing: number
  /** The cancelled sessions, listed apart. */
  cancelled: number
}

export type Coverage<TSession extends CoverageSession> = {
  rows: CoveredRow<TSession>[]
  cancelled: TSession[]
  counts: CoverageCounts
}

/** By start (ISO timestamps of one format compare as text), then by id. */
function bySessionStart(a: CoverageSession, b: CoverageSession): number {
  return a.startAt.localeCompare(b.startAt) || a.id.localeCompare(b.id)
}

/**
 * The coverage of `sessions`: each non-cancelled session with its own outline (`bySession`, keyed by session id), else
 * its activity's series outline (`bySeries`, keyed by activity id), else none; the cancelled sessions apart. Both lists
 * run by start, then id.
 */
export function sessionCoverage<TSession extends CoverageSession>(
  sessions: readonly TSession[],
  bySession: ReadonlyMap<string, CoverageOutline>,
  bySeries: ReadonlyMap<string, CoverageOutline>,
): Coverage<TSession> {
  const ordered = [...sessions].sort(bySessionStart)
  const cancelled = ordered.filter((session) => session.status === 'cancelled')
  const rows = ordered
    .filter((session) => session.status !== 'cancelled')
    .map((session): CoveredRow<TSession> => {
      const own = bySession.get(session.id)
      if (own) return { session, outline: { ...own, source: 'session' } }
      const series = bySeries.get(session.activityId)
      return { session, outline: series ? { ...series, source: 'series' } : null }
    })
  const covered = rows.filter((row) => row.outline !== null).length
  return {
    rows,
    cancelled,
    counts: { sessions: rows.length, covered, missing: rows.length - covered, cancelled: cancelled.length },
  }
}
