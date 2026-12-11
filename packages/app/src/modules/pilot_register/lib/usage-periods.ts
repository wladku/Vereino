// Folding usage rows over a period (operator usage statistics spec *Rules* → Week / month view; REQ-US03; #1396).
// Event metrics: the sum of the period's days; rolling metrics: the value of the period's last day that has one. A
// period without a row of the metric gives null ("—"), never 0.
import { isRollingUsageMetric, isUsageMetricKey, type CalendarDate } from '@vereino/core'

/** One stored count (`pilot_register_usage_days`): the day as `YYYY-MM-DD`. */
export type UsageRow = { day: CalendarDate; metric: string; value: number }

/** An inclusive range of club days. */
export type UsagePeriod = { from: CalendarDate; to: CalendarDate }

function inPeriod(row: UsageRow, period: UsagePeriod): boolean {
  return row.day >= period.from && row.day <= period.to
}

/** The metric's value over the period, or null without a row of it in the period (an unknown key gives null). */
export function foldMetric(rows: readonly UsageRow[], metric: string, period: UsagePeriod): number | null {
  if (!isUsageMetricKey(metric)) return null
  const kept = rows.filter((row) => row.metric === metric && inPeriod(row, period))
  if (kept.length === 0) return null
  if (!isRollingUsageMetric(metric)) return kept.reduce((sum, row) => sum + row.value, 0)
  return kept.reduce((last, row) => (row.day > last.day ? row : last)).value
}

/** The latest day among the rows, or null for none. */
export function latestDay(rows: readonly UsageRow[]): CalendarDate | null {
  return rows.reduce<CalendarDate | null>(
    (latest, row) => (latest === null || row.day > latest ? row.day : latest),
    null,
  )
}

/** The value of `metric` on exactly `day`, or null. */
export function valueOn(rows: readonly UsageRow[], metric: string, day: CalendarDate): number | null {
  return rows.find((row) => row.metric === metric && row.day === day)?.value ?? null
}
