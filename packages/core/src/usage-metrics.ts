// The usage metric catalogue and the contributor contract of the operator usage statistics (operator usage statistics
// spec *Domain Vocabulary* → Metric catalogue, DD-US02, REQ-US02; #1396). `pilot_register` stores one integer per
// club, club day and key; each source module (`people`, `activities`, `communication`, `payments`) registers one
// optional DI service `pilotRegisterUsage.<module>` that counts its own records in the club's scope and returns only
// integers keyed by the catalogue. The type lives here, framework-free, so the four modules never import
// `pilot_register` (and `pilot_register` never imports them).
import type { CalendarDate } from '#src/calendar-date'

/** The roles a sign-in metric is split by; `any` counts each user of the club once. */
export const USAGE_ROLES = ['club_admin', 'coach', 'guardian', 'participant', 'any'] as const
export type UsageRole = (typeof USAGE_ROLES)[number]

function perRole<P extends string>(prefix: P): `${P}.${UsageRole}`[] {
  return USAGE_ROLES.map((role) => `${prefix}.${role}` as const)
}

/**
 * Rolling metrics: measured once, at the run, for the previous club day only (DD-US06); a missed day stays a gap.
 * `staff_days_since_signin` is absent when no staff user ever signed in.
 */
export const ROLLING_USAGE_METRICS = [
  ...perRole('signins_7d'),
  ...perRole('signins_30d'),
  ...perRole('accounts'),
  'staff_days_since_signin',
] as const

/** Event metrics: records of one club day; the daily step catches up the last 7 days without a row. */
export const EVENT_USAGE_METRICS = [
  'sessions.held',
  'sessions.attendance_recorded',
  'sessions.cancelled',
  'attendance.family_declarations',
  'club_events.created',
  'messages.staff',
  'messages.family',
  'charges.issued',
  'payments.recorded',
] as const

export const USAGE_METRIC_KEYS = [...ROLLING_USAGE_METRICS, ...EVENT_USAGE_METRICS] as const

export type UsageMetricKey = (typeof USAGE_METRIC_KEYS)[number]

/** What a contributor returns: a non-negative integer per key it owns; a key it cannot count is left out. */
export type UsageCounts = Partial<Record<UsageMetricKey, number>>

/** The club scope of the club's own job (never a request's). */
export type UsageClubScope = { tenantId: string; organizationId: string }

/** One club day to count. */
export type UsageCountRequest = {
  /** The club day (`YYYY-MM-DD`, the club's time zone). */
  day: CalendarDate
  timeZone: string
  /** The club day's bounds as instants: `from` inclusive, `to` exclusive. */
  from: Date
  to: Date
  /** The run's instant: the rolling windows end here. */
  runAt: Date
  /** Whether rolling metrics are measured (only for the previous day of a daily run); event-only callers ignore it. */
  rolling: boolean
}

/** The optional DI service each source module registers under `pilotRegisterUsageToken(<module>)`. */
export type PilotRegisterUsageContributor<Em = unknown> = {
  count(em: Em, scope: UsageClubScope, request: UsageCountRequest): Promise<UsageCounts>
}

/** The source modules, in the order the daily step asks them. */
export const USAGE_CONTRIBUTOR_MODULES = ['people', 'activities', 'communication', 'payments'] as const
export type UsageContributorModule = (typeof USAGE_CONTRIBUTOR_MODULES)[number]

/** The keys each module owns; a contributor's answer is refused for any other key. */
export const USAGE_MODULE_METRICS: Readonly<Record<UsageContributorModule, readonly UsageMetricKey[]>> = {
  people: ROLLING_USAGE_METRICS,
  activities: [
    'sessions.held',
    'sessions.attendance_recorded',
    'sessions.cancelled',
    'attendance.family_declarations',
    'club_events.created',
  ],
  communication: ['messages.staff', 'messages.family'],
  payments: ['charges.issued', 'payments.recorded'],
}

/** The DI token of a module's contributor (`pilotRegisterUsage.people`, …). */
export function pilotRegisterUsageToken(module: UsageContributorModule): string {
  return `pilotRegisterUsage.${module}`
}

const ROLLING = new Set<string>(ROLLING_USAGE_METRICS)
const KNOWN = new Set<string>(USAGE_METRIC_KEYS)

export function isUsageMetricKey(key: string): key is UsageMetricKey {
  return KNOWN.has(key)
}

export function isRollingUsageMetric(key: UsageMetricKey): boolean {
  return ROLLING.has(key)
}
