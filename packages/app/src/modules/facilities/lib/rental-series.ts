// Pure rules of a season rental series (season rentals spec *Domain Vocabulary and Business Rules*, DD-SR02, DD-SR05,
// DD-SR10, REQ-SR01–REQ-SR03; #1243): the weekly pattern as the P-24 recurrence subset (`FREQ=WEEKLY`, `INTERVAL`
// 1–4, `BYDAY`, a required `UNTIL`, `EXDATE`), its dates (at most 300 days and 150 dates), which dates a save must
// refuse, the status derived from the dates, the dates "cancel from date" takes, and the totals. Nothing here reads
// the database or the clock (S3.5): `now` and the club time zone are parameters.
import {
  Recurrence,
  WEEKDAYS,
  calendarDateInZone,
  calendarDaysBetween,
  isCalendarDate,
  isLocalTime,
  occurrenceDates,
  weekdayOf,
  zonedInstant,
  type CalendarDate,
  type Weekday,
} from '@vereino/core'
import type { RentalChargeState } from './rental-record'
import { OCCUPYING_RENTAL_STATUSES, type RentalStatus } from './rentals'

/** DD-SR05: the last date lies at most 300 days after the first (about one Orlik season, September–June). */
export const SERIES_MAX_DAYS = 300
/** DD-SR05: at most 150 dates after the exceptions. */
export const SERIES_MAX_DATES = 150
/** Every n-th week, n from 1 to 4. */
export const SERIES_MAX_INTERVAL = 4

export type SeriesPatternError = 'rental_series_pattern_invalid' | 'rental_series_too_long' | 'rental_series_empty'

/** A series pattern as staff enter it: ISO weekdays 1–7, every n-th week, the first and last date, exceptions. */
export type SeriesPattern = {
  readonly weekdays: readonly number[]
  readonly interval: number
  readonly startsOn: CalendarDate
  readonly endsOn: CalendarDate
  readonly exdates: readonly CalendarDate[]
}

export type SeriesDates =
  | { readonly ok: true; readonly rule: Recurrence; readonly dates: CalendarDate[] }
  | { readonly ok: false; readonly code: SeriesPatternError }

/** ISO weekday 1 (Monday) … 7 (Sunday) → the RFC weekday; null outside 1–7. */
export function rfcWeekday(isoWeekday: number): Weekday | null {
  return Number.isInteger(isoWeekday) && isoWeekday >= 1 && isoWeekday <= 7
    ? (WEEKDAYS[isoWeekday - 1] as Weekday)
    : null
}

/** The RFC weekday → ISO weekday 1–7. */
export function isoWeekday(day: Weekday): number {
  return WEEKDAYS.indexOf(day) + 1
}

/**
 * The dates of a pattern (REQ-SR01): `rental_series_pattern_invalid` for an empty or unknown weekday, an interval
 * outside 1–4, an unreal date or a last date before the first; `rental_series_too_long` beyond 300 days or 150 dates;
 * `rental_series_empty` when the exceptions leave no date.
 */
export function seriesDates(pattern: SeriesPattern): SeriesDates {
  const byDay = pattern.weekdays.map(rfcWeekday)
  const interval = pattern.interval
  const validDates = [pattern.startsOn, pattern.endsOn, ...pattern.exdates].every((date) => isCalendarDate(date))
  if (
    byDay.length === 0 ||
    byDay.some((day) => day === null) ||
    !Number.isInteger(interval) ||
    interval < 1 ||
    interval > SERIES_MAX_INTERVAL ||
    !validDates ||
    pattern.endsOn < pattern.startsOn
  ) {
    return { ok: false, code: 'rental_series_pattern_invalid' }
  }
  if (calendarDaysBetween(pattern.startsOn, pattern.endsOn) > SERIES_MAX_DAYS) {
    return { ok: false, code: 'rental_series_too_long' }
  }
  const days = new Set(byDay as Weekday[])
  const rule: Recurrence = {
    freq: 'WEEKLY',
    interval,
    byDay: WEEKDAYS.filter((day) => days.has(day)),
    until: pattern.endsOn,
    count: null,
    exdates: [...new Set(pattern.exdates)].sort(),
  }
  const dates = occurrenceDates(rule, pattern.startsOn, { from: pattern.startsOn, to: pattern.endsOn })
  if (dates.length === 0) return { ok: false, code: 'rental_series_empty' }
  if (dates.length > SERIES_MAX_DATES) return { ok: false, code: 'rental_series_too_long' }
  return { ok: true, rule, dates }
}

/** The same rule with more exception dates (the dates staff skipped), sorted and without repeats. */
export function withExdates(rule: Recurrence, extra: readonly CalendarDate[]): Recurrence {
  return { ...rule, exdates: [...new Set([...rule.exdates, ...extra])].sort() }
}

/** The start instant of a date's rental at the series' wall time in the club zone (DD-G02). */
export function seriesStart(date: CalendarDate, startTime: string, timeZone: string): Date {
  return zonedInstant(date, startTime, timeZone)
}

/** True for a wall time `HH:MM` a series may start at. */
export function seriesTimeValid(value: string): boolean {
  return /^\d{2}:\d{2}$/.test(value) && isLocalTime(value)
}

/** A date as the save judges it: its issue codes (none = free). */
export type JudgedDate = { readonly date: CalendarDate; readonly issues: readonly { code: string }[] }

/**
 * The dates a save refuses (DD-SR02): every date with an issue that staff did not skip. Empty means the save may go
 * ahead with the free, not skipped dates.
 */
export function refusedDates<T extends JudgedDate>(dates: readonly T[], skip: ReadonlySet<CalendarDate>): T[] {
  return dates.filter((date) => date.issues.length > 0 && !skip.has(date.date))
}

/** The dates a save creates: free and not skipped. */
export function datesToCreate<T extends JudgedDate>(dates: readonly T[], skip: ReadonlySet<CalendarDate>): T[] {
  return dates.filter((date) => date.issues.length === 0 && !skip.has(date.date))
}

export const SERIES_STATUSES = ['active', 'ended', 'cancelled'] as const
export type SeriesStatus = (typeof SERIES_STATUSES)[number]

/** A date of a series as the status and the totals read it. */
export type SeriesDateShape = { readonly status: RentalStatus; readonly startsAt: Date }

/**
 * The derived status (DD-SR10): `active` while a date still holds its slot (`requested` or `confirmed`) and lies
 * ahead; otherwise `cancelled` once "cancel from date" left nothing, else `ended`.
 */
export function seriesStatus(cancelledAt: Date | null, dates: readonly SeriesDateShape[], now: Date): SeriesStatus {
  const ahead = dates.some(
    (date) => OCCUPYING_RENTAL_STATUSES.includes(date.status) && date.startsAt.getTime() > now.getTime(),
  )
  if (ahead) return 'active'
  return cancelledAt ? 'cancelled' : 'ended'
}

/**
 * The dates "cancel from date" cancels (REQ-SR03): each holding its slot (`requested` or `confirmed`, the only states
 * with a cancel transition) whose start falls on or after `fromDate` in the club zone.
 */
export function datesFrom<T extends SeriesDateShape>(
  dates: readonly T[],
  fromDate: CalendarDate,
  timeZone: string,
): T[] {
  return dates.filter(
    (date) =>
      OCCUPYING_RENTAL_STATUSES.includes(date.status) && calendarDateInZone(date.startsAt, timeZone) >= fromDate,
  )
}

/** The statuses whose amount the renter owes (a free cancellation, a rejection or an expiry owes nothing). */
export const OWED_RENTAL_STATUSES: readonly RentalStatus[] = [
  'requested',
  'confirmed',
  'done',
  'cancelled_late',
  'no_show',
]

export type SeriesTotals = { readonly total: number; readonly open: number }

/**
 * The series' total (the owed dates' amounts) and the part still open: an owed date whose charge is open or partly
 * paid, or — without a charge — one still `requested` (the register has no payment yet).
 */
export function seriesTotals(
  dates: readonly { status: RentalStatus; amount: number; chargeState: RentalChargeState }[],
): SeriesTotals {
  let total = 0
  let open = 0
  for (const date of dates) {
    if (!OWED_RENTAL_STATUSES.includes(date.status)) continue
    total += date.amount
    const unpaidCharge = date.chargeState === 'open' || date.chargeState === 'partially_paid'
    if (unpaidCharge || (date.chargeState === 'none' && date.status === 'requested')) open += date.amount
  }
  return { total, open }
}

/** The ISO weekdays of a stored rule (for the form and the list), Monday first; empty for an unreadable rule. */
export function ruleWeekdays(rrule: string): number[] {
  const parsed = Recurrence.parse(rrule)
  return parsed.ok ? parsed.value.byDay.map(isoWeekday) : []
}

/** The interval of a stored rule (1 for an unreadable rule). */
export function ruleInterval(rrule: string): number {
  const parsed = Recurrence.parse(rrule)
  return parsed.ok ? parsed.value.interval : 1
}

/** The weekday of a club date as ISO 1–7 (the "Make a season series" prefill). */
export function isoWeekdayOf(date: CalendarDate): number {
  return isoWeekday(weekdayOf(date))
}
