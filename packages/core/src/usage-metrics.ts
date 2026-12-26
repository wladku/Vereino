// The usage metric catalogue and the contributor contract of the operator usage statistics (operator usage statistics
// spec *Domain Vocabulary* → Metric catalogue, DD-US02, REQ-US02; #1396). `pilot_register` stores one integer per
// club, club day and key; each source module (`people`, `activities`, `communication`, `payments`, and since #1951
// `groups` and `facilities`) registers one optional DI service `clubUsageCounts.<module>` that counts its own records
// in the club's scope and returns only integers keyed by the catalogue. The type lives here, framework-free, so the
// source modules never import the consumer (and the consumer never imports them).
import type { CalendarDate } from '#src/calendar-date'

/** The roles a sign-in metric is split by; `any` counts each user of the club once. */
export const USAGE_ROLES = ['club_admin', 'coach', 'guardian', 'participant', 'any'] as const
export type UsageRole = (typeof USAGE_ROLES)[number]

function perRole<P extends string>(prefix: P): `${P}.${UsageRole}`[] {
  return USAGE_ROLES.map((role) => `${prefix}.${role}` as const)
}

/**
 * The adoption totals (#1951): how much of the club lives in Vereino at the end of the club day. Persons are counted
 * once; a total is rolling (measured only for the previous day of a daily run).
 */
const ADOPTION_TOTALS = [
  'adoption.staff.total',
  'adoption.participants.total',
  'adoption.guardians_with_account.total',
  'adoption.groups.total',
  'adoption.sessions.total',
  'adoption.places.total',
  'adoption.bookings.total',
  'adoption.charges.total',
  'adoption.payments.total',
] as const

/** What the club added during the club day (#1951): event metrics, one row per day like the other events. */
const ADOPTION_ADDED = [
  'adoption.staff.added',
  'adoption.participants.added',
  'adoption.guardians_with_account.added',
  'adoption.groups.added',
  'adoption.places.added',
  'adoption.bookings.added',
] as const

/**
 * Rolling metrics: measured once, at the run, for the previous club day only (DD-US06); a missed day stays a gap.
 * `staff_days_since_signin` is absent when no staff user ever signed in.
 */
export const ROLLING_USAGE_METRICS = [
  ...perRole('signins_7d'),
  ...perRole('signins_30d'),
  ...perRole('accounts'),
  'staff_days_since_signin',
  ...ADOPTION_TOTALS,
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
  ...ADOPTION_ADDED,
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

/** The optional DI service each source module registers under `clubUsageCountsToken(<module>)`. */
export type ClubUsageCountsContributor<Em = unknown> = {
  count(em: Em, scope: UsageClubScope, request: UsageCountRequest): Promise<UsageCounts>
}

/** The source modules, in the order the daily step asks them. */
export const USAGE_CONTRIBUTOR_MODULES = [
  'people',
  'activities',
  'communication',
  'payments',
  'groups',
  'facilities',
] as const
export type UsageContributorModule = (typeof USAGE_CONTRIBUTOR_MODULES)[number]

/** The keys each module owns; a contributor's answer is refused for any other key. */
export const USAGE_MODULE_METRICS: Readonly<Record<UsageContributorModule, readonly UsageMetricKey[]>> = {
  people: [
    ...perRole('signins_7d'),
    ...perRole('signins_30d'),
    ...perRole('accounts'),
    'staff_days_since_signin',
    'adoption.staff.total',
    'adoption.staff.added',
    'adoption.guardians_with_account.total',
    'adoption.guardians_with_account.added',
  ],
  activities: [
    'sessions.held',
    'sessions.attendance_recorded',
    'sessions.cancelled',
    'attendance.family_declarations',
    'club_events.created',
    'adoption.sessions.total',
  ],
  communication: ['messages.staff', 'messages.family'],
  payments: ['charges.issued', 'payments.recorded', 'adoption.charges.total', 'adoption.payments.total'],
  groups: [
    'adoption.participants.total',
    'adoption.participants.added',
    'adoption.groups.total',
    'adoption.groups.added',
  ],
  facilities: ['adoption.places.total', 'adoption.places.added', 'adoption.bookings.total', 'adoption.bookings.added'],
}

/** The DI token of a module's contributor (`clubUsageCounts.people`, …). */
export function clubUsageCountsToken(module: UsageContributorModule): string {
  return `clubUsageCounts.${module}`
}

const ROLLING = new Set<string>(ROLLING_USAGE_METRICS)
const KNOWN = new Set<string>(USAGE_METRIC_KEYS)

export function isUsageMetricKey(key: string): key is UsageMetricKey {
  return KNOWN.has(key)
}

export function isRollingUsageMetric(key: UsageMetricKey): boolean {
  return ROLLING.has(key)
}

/** How many distinct ids the lists hold together: a person in two lists is counted once (#1951). */
export function countDistinct(...lists: Iterable<string>[]): number {
  const ids = new Set<string>()
  for (const list of lists) for (const id of list) ids.add(id)
  return ids.size
}

/** How many distinct ids of `current` are not in `previous`: who joined since the earlier measure (#1951). */
export function countNewcomers(current: Iterable<string>, previous: Iterable<string>): number {
  const before = new Set(previous)
  const newcomers = new Set<string>()
  for (const id of current) if (!before.has(id)) newcomers.add(id)
  return newcomers.size
}
