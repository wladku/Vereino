// The catalogue rules of the operator usage statistics (operator usage statistics spec *Metric catalogue*, *Rules* →
// Usage row, Absent metric, Catch-up; REQ-US01, REQ-US02; #1400). Pure. A contributor's answer is checked before it is
// stored: only catalogue keys its module owns, only integers ≥ 0 (anything else is dropped and logged, never stored),
// so no row can hold an id, a name, a text or an amount. The daily step asks each module for the event metrics of any
// of the last 7 club days that has none of its keys yet, and for the rolling metrics of the previous day only.
import {
  USAGE_METRIC_KEYS,
  addCalendarDays,
  isUsageMetricKey,
  usageMetricKind,
  usageMetricSource,
  usageMetricsOf,
  type CalendarDate,
  type UsageCounts,
  type UsageMetricKey,
  type UsageSource,
} from '@vereino/core'

/** How many club days back the daily step fills event metrics that have no row (the catch-up window). */
export const USAGE_CATCH_UP_DAYS = 7

/** The largest value a usage row stores (`integer` column). */
const MAX_VALUE = 2_147_483_647

export type UsageRow = { day: CalendarDate; metric: UsageMetricKey; value: number }

export type SanitizedCounts = { counts: UsageCounts; dropped: string[] }

/**
 * The keys of `raw` that `source` owns, with a safe integer value ≥ 0; rolling keys only when `rolling` is asked.
 * Everything else is returned in `dropped` (key names only) for the log.
 */
export function sanitizeUsageCounts(raw: unknown, source: UsageSource, rolling: boolean): SanitizedCounts {
  const counts: UsageCounts = {}
  const dropped: string[] = []
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { counts, dropped: ['<not an object>'] }
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const owned = isUsageMetricKey(key) && usageMetricSource(key) === source
    const wanted = owned && (rolling || usageMetricKind(key) === 'event')
    const valid = typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_VALUE
    if (wanted && valid) counts[key] = value
    else dropped.push(key)
  }
  return { counts, dropped }
}

/** The rows of one day's counts, in catalogue order. */
export function usageRowsOf(day: CalendarDate, counts: UsageCounts): UsageRow[] {
  return USAGE_METRIC_KEYS.flatMap((metric) => {
    const value = counts[metric]
    return value === undefined ? [] : [{ day, metric, value }]
  })
}

/** The key of a stored (day, metric) pair. */
export function usageCellKey(day: CalendarDate, metric: string): string {
  return `${day}|${metric}`
}

export type UsageAsk = { day: CalendarDate; rolling: boolean }

/**
 * The days to ask `source` for on a run whose club "today" is `today`: each of the last `USAGE_CATCH_UP_DAYS` club
 * days (yesterday first) that has none of the source's keys in `stored`; a source of rolling metrics only yesterday
 * (a missed day of sign-ins cannot be measured later, DD-US06).
 */
export function usageDaysToAsk(
  today: CalendarDate,
  source: UsageSource,
  stored: ReadonlySet<string>,
  catchUpDays: number = USAGE_CATCH_UP_DAYS,
): UsageAsk[] {
  const keys = usageMetricsOf(source)
  const rollingSource = keys.every((key) => usageMetricKind(key) === 'rolling')
  const span = rollingSource ? 1 : catchUpDays
  const asks: UsageAsk[] = []
  for (let back = 1; back <= span; back += 1) {
    const day = addCalendarDays(today, -back)
    if (keys.some((key) => stored.has(usageCellKey(day, key)))) continue
    asks.push({ day, rolling: back === 1 })
  }
  return asks
}
