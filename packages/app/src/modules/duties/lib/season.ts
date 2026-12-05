// The period of the fairness view (volunteer duty spec REQ-VD15, vocabulary *Season*, Q-VD07; phase 4, #1129): by
// default the club season that holds today, 1 September to 31 August; the coordinator may pick another from–to of at most
// 400 days. Pure: the caller passes the club-zone date of today.
import { addCalendarDays, calendarDaysBetween, isCalendarDate, zonedInstant, type CalendarDate } from '@vereino/core'

/** Q-VD07 (default applied 2026-12-03, #1079): the season starts on this month and day. */
export const SEASON_START_MONTH = 9
/** The longest from–to the coordinator may pick, both days counted. */
export const PERIOD_MAX_DAYS = 400

export type Period = { from: CalendarDate; to: CalendarDate }

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** The season that holds `date`: 1 September of its starting year to 31 August of the next. */
export function seasonOf(date: CalendarDate): Period {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const start = month >= SEASON_START_MONTH ? year : year - 1
  return { from: `${String(start)}-${pad(SEASON_START_MONTH)}-01`, to: `${String(start + 1)}-08-31` }
}

/**
 * The period asked for: the season of `today` when neither bound is given, else both bounds, `from ≤ to`, at most 400
 * days with both counted. Null when the request is invalid (400 `duties_period_invalid`).
 */
export function periodOf(today: CalendarDate, from: string | undefined, to: string | undefined): Period | null {
  if (from === undefined && to === undefined) return seasonOf(today)
  if (!isCalendarDate(from) || !isCalendarDate(to)) return null
  const days = calendarDaysBetween(from, to)
  if (days < 0 || days + 1 > PERIOD_MAX_DAYS) return null
  return { from, to }
}

/** The instants of a period in the club zone: from its first day's start to the start of the day after its last. */
export function periodInstants(period: Period, timeZone: string): { startsAt: Date; endsBefore: Date } {
  return {
    startsAt: zonedInstant(period.from, '00:00', timeZone),
    endsBefore: zonedInstant(addCalendarDays(period.to, 1), '00:00', timeZone),
  }
}
