// The `activities.publicSchedule` block of a public section page (club spec DD-28, DD-29, REQ-025; #91): for each
// public group, its regular days and times with the place (from the active series) and its next three sessions, a
// cancelled one marked as cancelled. The club's one-off events moved to their own page P-06 (`public-events.ts`, #263).
// Pure: the service passes the rows, the place names and the club zone; no participant, roster or coach ever enters
// this block.
import { Recurrence, WEEKDAYS, addCalendarDays, type CalendarDate, type Weekday } from '@vereino/core'
import { ACTIVITY_RECURRENCE, localDateTime } from './activities-rules'
import type { TypedVenue } from './venue'

/** How many next sessions a group card shows (README P-02). */
export const UPCOMING_SESSIONS = 3

/** A series of a public group as the service reads it. */
export type PublicSeriesRow = {
  id: string
  groupId: string
  recurrenceRule: string | null
  /** The series' first and last day (`ends_on`); a daily series names its span from them (DD-AD10). */
  startsOn: CalendarDate
  endsOn: CalendarDate | null
  defaultStartTime: string
  defaultEndTime: string
  /** A series always has a club place; null only for a one-off at a typed venue (REQ-A08). */
  defaultPlaceId: string | null
}

/** A session of a public group or event as the service reads it, with its instants. */
export type PublicSessionRow = {
  activityId: string
  groupId: string
  startAt: Date
  endAt: Date
  /** Null at a typed venue (REQ-A08). */
  placeId: string | null
  /** The typed venue of a one-off event (REQ-A08); absent or null at a club place. */
  venue?: TypedVenue | null
  status: string
}

/** The days of a daily series, first and last (inclusive): "every day, from … to …" (DD-AD10). */
export type PublicDailySpan = { from: CalendarDate; to: CalendarDate }

export type PublicSeries = {
  /** Every weekday for a daily series, so a reader that knows only weekdays still shows it. */
  weekdays: Weekday[]
  /** Only on a daily series (a weekly series' payload is unchanged). */
  daily?: PublicDailySpan
  startTime: string
  endTime: string
  place: string | null
}

export type PublicSession = {
  date: CalendarDate
  startTime: string
  endTime: string
  place: string | null
  cancelled: boolean
}

export type PublicGroupSchedule = { groupId: string; series: PublicSeries[]; upcoming: PublicSession[] }

export type PublicScheduleBlock = { groups: PublicGroupSchedule[] }

/** `HH:mm` of a stored `HH:mm[:ss]` time. */
export function shortTime(time: string): string {
  return time.slice(0, 5)
}

/**
 * The weekdays of a stored rule in `WEEKDAYS` order — all of them for a daily rule; none for a one-off activity or an
 * unreadable rule.
 */
export function seriesWeekdays(rule: string | null): Weekday[] {
  if (!rule) return []
  const parsed = Recurrence.parse(rule, [], ACTIVITY_RECURRENCE)
  if (!parsed.ok) return []
  if (parsed.value.freq === 'DAILY') return [...WEEKDAYS]
  return WEEKDAYS.filter((day) => parsed.value.byDay.includes(day))
}

/**
 * The first and last day of a daily series: from its first day to the earlier of the rule's end (`UNTIL`, or the
 * `COUNT`-th day) and the series' `ends_on`; null for a weekly, one-off or unreadable rule.
 */
export function seriesDailySpan(
  rule: string | null,
  startsOn: CalendarDate,
  endsOn: CalendarDate | null,
): PublicDailySpan | null {
  if (!rule) return null
  const parsed = Recurrence.parse(rule, [], ACTIVITY_RECURRENCE)
  if (!parsed.ok || parsed.value.freq !== 'DAILY') return null
  // A daily rule always ends: `UNTIL` or `COUNT` (core `Recurrence.parse`).
  const ruleEnd = parsed.value.until ?? addCalendarDays(startsOn, (parsed.value.count as number) - 1)
  return { from: startsOn, to: endsOn !== null && endsOn < ruleEnd ? endsOn : ruleEnd }
}

/** The name a guest sees for a session's location: its typed venue, else its club place; null when unknown. */
export function sessionPlaceName(row: PublicSessionRow, places: ReadonlyMap<string, string>): string | null {
  if (row.venue) return row.venue.name
  return row.placeId ? (places.get(row.placeId) ?? null) : null
}

/** A session as a guest sees it: the club-zone date, times and place, and whether it is cancelled. */
export function publicSession(
  row: PublicSessionRow,
  places: ReadonlyMap<string, string>,
  timeZone: string,
): PublicSession {
  const start = localDateTime(row.startAt, timeZone)
  const end = localDateTime(row.endAt, timeZone)
  return {
    date: start.date,
    startTime: shortTime(start.time),
    endTime: shortTime(end.time),
    place: sessionPlaceName(row, places),
    cancelled: row.status === 'cancelled',
  }
}

/** Series in week order: by their first weekday, then by their start time. */
function bySeriesOrder(a: PublicSeries, b: PublicSeries): number {
  return WEEKDAYS.indexOf(a.weekdays[0]) - WEEKDAYS.indexOf(b.weekdays[0]) || a.startTime.localeCompare(b.startTime)
}

/**
 * The schedule block of a section page, or null when no public group has a series or an upcoming session. `groupIds`
 * are the public groups in page order; `sessions` are their future sessions of those series, in start order.
 */
export function publicScheduleBlock(
  groupIds: readonly string[],
  series: readonly PublicSeriesRow[],
  sessions: readonly PublicSessionRow[],
  places: ReadonlyMap<string, string>,
  timeZone: string,
): PublicScheduleBlock | null {
  const groups: PublicGroupSchedule[] = []
  for (const groupId of groupIds) {
    const own = series
      .filter((row) => row.groupId === groupId)
      .map((row) => {
        const daily = seriesDailySpan(row.recurrenceRule, row.startsOn, row.endsOn)
        return {
          weekdays: seriesWeekdays(row.recurrenceRule),
          ...(daily ? { daily } : {}),
          startTime: shortTime(row.defaultStartTime),
          endTime: shortTime(row.defaultEndTime),
          place: row.defaultPlaceId ? (places.get(row.defaultPlaceId) ?? null) : null,
        }
      })
      .filter((row) => row.weekdays.length > 0)
      .sort(bySeriesOrder)
    const upcoming = sessions
      .filter((row) => row.groupId === groupId)
      .slice(0, UPCOMING_SESSIONS)
      .map((row) => publicSession(row, places, timeZone))
    if (own.length > 0 || upcoming.length > 0) groups.push({ groupId, series: own, upcoming })
  }
  return groups.length > 0 ? { groups } : null
}

/** The club places of one public group's regular series (`groupSeriesPlaceIds`, #1891). */
export type PublicGroupPlaceIds = { groupId: string; placeIds: string[] }

/**
 * The club places of each public group's regular series as `publicScheduleBlock` lists them (#1891): the
 * `defaultPlaceId` of every series with weekdays, once each, in series order; `groupIds` in page order, a group
 * without such a series left out. Whether a place is published is the caller's question (`club_core` decides it).
 */
export function groupSeriesPlaceIds(
  groupIds: readonly string[],
  series: readonly PublicSeriesRow[],
): PublicGroupPlaceIds[] {
  const groups: PublicGroupPlaceIds[] = []
  for (const groupId of groupIds) {
    const placeIds = new Set<string>()
    for (const row of series) {
      if (row.groupId !== groupId || row.defaultPlaceId === null) continue
      if (seriesWeekdays(row.recurrenceRule).length === 0) continue
      placeIds.add(row.defaultPlaceId)
    }
    if (placeIds.size > 0) groups.push({ groupId, placeIds: [...placeIds] })
  }
  return groups
}
