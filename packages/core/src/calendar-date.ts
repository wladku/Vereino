// Calendar dates (`YYYY-MM-DD`, engineering standards S6.5) as plain strings. The caller converts an
// instant to a date in the club time zone; everything here compares dates only (S3.5: time is a parameter).

/** A calendar date `YYYY-MM-DD`. ISO dates of equal length order lexicographically, so `<` compares them. */
export type CalendarDate = string

const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

/** True when `value` is a real calendar date written as `YYYY-MM-DD` (rejects `2026-02-30`). */
export function isCalendarDate(value: unknown): value is CalendarDate {
  if (typeof value !== 'string') return false
  const match = CALENDAR_DATE_PATTERN.exec(value)
  if (!match) return false
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const probe = new Date(Date.UTC(year, month - 1, day))
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
}

/** Throws a `RangeError` naming `label` unless `value` is a calendar date. */
export function assertCalendarDate(value: unknown, label: string): asserts value is CalendarDate {
  if (!isCalendarDate(value)) throw new RangeError(`[internal] ${label} must be a YYYY-MM-DD calendar date`)
}

/**
 * One day formatter per time zone. Building an `Intl.DateTimeFormat` costs about ten times a `formatToParts` call, and
 * the attendance statistics read the date of every settled session of a season (TEST-ST10: about 1 800 per call,
 * #2018). A club runs in a handful of zones, so the cache stays small; an unknown zone throws and is never cached.
 */
const DAY_FORMATTERS = new Map<string, Intl.DateTimeFormat>()

function dayFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = DAY_FORMATTERS.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    DAY_FORMATTERS.set(timeZone, formatter)
  }
  return formatter
}

/**
 * The calendar date (`YYYY-MM-DD`) of the instant `now` in the IANA time zone `timeZone` — the club's "today" (S3.5:
 * the caller passes the instant). Shared by `people` and `groups`.
 */
export function calendarDateInZone(now: Date, timeZone: string): CalendarDate {
  const parts = dayFormatter(timeZone).formatToParts(now)
  const byType = Object.fromEntries(parts.map((entry) => [entry.type, entry.value])) as Record<string, string>
  return `${String(byType.year)}-${String(byType.month)}-${String(byType.day)}`
}
