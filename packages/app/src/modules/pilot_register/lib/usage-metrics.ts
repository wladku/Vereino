// The usage step's pure rules (operator usage statistics spec *Domain Vocabulary* → Metric catalogue, Club day,
// Catch-up; REQ-US01, REQ-US02, D-034; #1396): which club days and which source modules a daily run asks, a club
// day's bounds, and the validation of what a contributor returns. A contributor's answer is data from another module:
// only the catalogue keys that module owns, with a non-negative integer, pass; anything else is dropped and named so
// the caller can log it.
import {
  USAGE_MODULE_METRICS,
  addCalendarDays,
  isRollingUsageMetric,
  zonedInstant,
  type CalendarDate,
  type UsageContributorModule,
  type UsageMetricKey,
} from '@vereino/core'

/** How many club days back the step fills event metrics that have no row yet. */
export const USAGE_CATCH_UP_DAYS = 7

/** One club day a run counts, and the modules it asks for that day. */
export type UsageRunDay = { day: CalendarDate; rolling: boolean; modules: UsageContributorModule[] }

/** The key of a stored row in the `stored` set: `day|metric`. */
export function storedKey(day: CalendarDate, metric: string): string {
  return `${day}|${metric}`
}

/**
 * The days and modules a run on `today` asks: yesterday asks every registered module (rolling metrics are measured
 * once, at the run, DD-US06); each of the 6 days before asks only the modules with an event metric that has no row
 * yet (`stored`, keys from `storedKey`). Days with nothing to ask are left out; newest first.
 */
export function usageRunDays(
  today: CalendarDate,
  registered: readonly UsageContributorModule[],
  stored: ReadonlySet<string>,
): UsageRunDay[] {
  const days: UsageRunDay[] = []
  if (registered.length > 0) days.push({ day: addCalendarDays(today, -1), rolling: true, modules: [...registered] })
  for (let back = 2; back <= USAGE_CATCH_UP_DAYS; back += 1) {
    const day = addCalendarDays(today, -back)
    const modules = registered.filter((module) =>
      USAGE_MODULE_METRICS[module].some(
        (metric) => !isRollingUsageMetric(metric) && !stored.has(storedKey(day, metric)),
      ),
    )
    if (modules.length > 0) days.push({ day, rolling: false, modules })
  }
  return days
}

/** The club day's bounds as instants: midnight to the next midnight in the club's time zone. */
export function clubDayBounds(day: CalendarDate, timeZone: string): { from: Date; to: Date } {
  return { from: zonedInstant(day, '00:00', timeZone), to: zonedInstant(addCalendarDays(day, 1), '00:00', timeZone) }
}

export type SanitizedCounts = { values: Array<[UsageMetricKey, number]>; dropped: string[] }

/**
 * The keys `module` owns with a non-negative safe integer; rolling keys only when `rolling` (a catch-up day never
 * stores one, DD-US06). Every other key is listed in `dropped`.
 */
export function sanitizeUsageCounts(raw: unknown, module: UsageContributorModule, rolling: boolean): SanitizedCounts {
  const values: Array<[UsageMetricKey, number]> = []
  const dropped: string[] = []
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { values, dropped }
  const owned = new Set<string>(USAGE_MODULE_METRICS[module])
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const valid =
      owned.has(key) &&
      (rolling || !isRollingUsageMetric(key as UsageMetricKey)) &&
      typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= 0
    if (valid) values.push([key as UsageMetricKey, value])
    else dropped.push(key)
  }
  return { values, dropped }
}
