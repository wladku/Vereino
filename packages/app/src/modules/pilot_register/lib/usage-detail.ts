// The club detail of the operator usage statistics (spec *UI* → `/backend/operator/usage/[pilotId]`, *API* → `GET
// /api/pilot_register/usage/clubs/{pilotId}`; REQ-US05, REQ-US12; #1397). Pure: the requested range (at most 400 club
// days; default the last 90 days ending yesterday), its periods by day, ISO week (Monday) or calendar month, and one
// series per catalogue metric folded over each period (event metrics summed, rolling metrics the period's last value).
// A period without a row of the metric is null: a gap in the chart, never 0.
import {
  USAGE_METRIC_KEYS,
  addCalendarDays,
  calendarDaysBetween,
  type CalendarDate,
  type UsageMetricKey,
} from '@vereino/core'
import { foldMetric, type UsagePeriod, type UsageRow } from './usage-periods'

export const USAGE_GRANULARITIES = ['day', 'week', 'month'] as const
export type UsageGranularity = (typeof USAGE_GRANULARITIES)[number]

/** The longest range one request may read (`usage_range_too_long` above it). */
export const USAGE_RANGE_MAX_DAYS = 400
/** The default range: the last 90 club days ending yesterday. */
export const USAGE_RANGE_DEFAULT_DAYS = 90

export type RangeResult = { ok: true; range: UsagePeriod } | { ok: false; reason: 'invalid' | 'too_long' }

/** The range of a request on `today`: both bounds or the default; `to` before `from` is invalid. */
export function usageRange(today: CalendarDate, from?: CalendarDate, to?: CalendarDate): RangeResult {
  const end = to ?? addCalendarDays(today, -1)
  const start = from ?? addCalendarDays(end, -(USAGE_RANGE_DEFAULT_DAYS - 1))
  const days = calendarDaysBetween(start, end) + 1
  if (days < 1) return { ok: false, reason: 'invalid' }
  if (days > USAGE_RANGE_MAX_DAYS) return { ok: false, reason: 'too_long' }
  return { ok: true, range: { from: start, to: end } }
}

/** The start of the period holding `day`: the day, its ISO week's Monday or its month's first day. */
export function periodStart(day: CalendarDate, granularity: UsageGranularity): CalendarDate {
  if (granularity === 'day') return day
  if (granularity === 'month') return `${day.slice(0, 7)}-01`
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7
  return addCalendarDays(day, -weekday)
}

/** The periods covering the range, each clipped to it; labelled by the period's start. */
export function usagePeriods(
  range: UsagePeriod,
  granularity: UsageGranularity,
): Array<UsagePeriod & { label: string }> {
  const periods: Array<UsagePeriod & { label: string }> = []
  let day = range.from
  while (day <= range.to) {
    const label = periodStart(day, granularity)
    let end = day
    while (end < range.to && periodStart(addCalendarDays(end, 1), granularity) === label) end = addCalendarDays(end, 1)
    periods.push({ label, from: day, to: end })
    day = addCalendarDays(end, 1)
  }
  return periods
}

export type SeriesPoint = { period: CalendarDate; value: number | null }

/** One series per catalogue metric over the periods. */
export function usageSeries(
  rows: readonly UsageRow[],
  periods: ReadonlyArray<UsagePeriod & { label: string }>,
): Record<UsageMetricKey, SeriesPoint[]> {
  return Object.fromEntries(
    USAGE_METRIC_KEYS.map((metric) => [
      metric,
      periods.map((period) => ({ period: period.label, value: foldMetric(rows, metric, period) })),
    ]),
  ) as Record<UsageMetricKey, SeriesPoint[]>
}
