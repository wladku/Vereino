// Folding stored usage rows over a period (operator usage statistics spec *Rules* → Week / month view; REQ-US03,
// REQ-US04; #1400). Pure: an event metric is the sum of the period's days, a rolling metric the value of the last day
// of the period that has one; a period without a row of a metric is null ("—"), never 0.
import { USAGE_METRIC_KEYS, usageMetricKind, type CalendarDate, type UsageMetricKey } from '@vereino/core'

export type UsageDayRow = { day: CalendarDate; metric: string; value: number }

export type UsagePeriod = { from: CalendarDate; to: CalendarDate }

function inPeriod(row: UsageDayRow, metric: string, period: UsagePeriod): boolean {
  return row.metric === metric && row.day >= period.from && row.day <= period.to
}

/** The sum of `metric` over the period's days; null when no day has it. */
export function sumOver(rows: readonly UsageDayRow[], metric: string, period: UsagePeriod): number | null {
  const kept = rows.filter((row) => inPeriod(row, metric, period))
  return kept.length === 0 ? null : kept.reduce((sum, row) => sum + row.value, 0)
}

/** The last day of the period that has `metric`, with its value; null when none has it. */
export function lastOver(
  rows: readonly UsageDayRow[],
  metric: string,
  period: UsagePeriod,
): { day: CalendarDate; value: number } | null {
  let last: UsageDayRow | null = null
  for (const row of rows) if (inPeriod(row, metric, period) && (!last || row.day > last.day)) last = row
  return last ? { day: last.day, value: last.value } : null
}

/** Every catalogue metric of the period: event metrics summed, rolling metrics from their last day. */
export function foldPeriod(rows: readonly UsageDayRow[], period: UsagePeriod): Record<UsageMetricKey, number | null> {
  const folded = {} as Record<UsageMetricKey, number | null>
  for (const metric of USAGE_METRIC_KEYS) {
    folded[metric] =
      usageMetricKind(metric) === 'event'
        ? sumOver(rows, metric, period)
        : (lastOver(rows, metric, period)?.value ?? null)
  }
  return folded
}

/** The latest day any row has; null without rows. */
export function latestUsageDay(rows: readonly UsageDayRow[]): CalendarDate | null {
  return rows.reduce<CalendarDate | null>((latest, row) => (!latest || row.day > latest ? row.day : latest), null)
}
