// The usage metric catalogue and the contributor contract of the operator usage statistics (operator usage
// statistics spec *Domain Vocabulary* → Metric catalogue, DD-US02, Q-US04; #1400). `pilot_register` asks each owning
// module through the optional DI token `pilotRegisterUsage.<module>` for the integers of one club day, in the club's
// own scope; a contributor returns a map of the catalogue keys it owns to non-negative integers and nothing else (no
// id, no name, no text, no amount). The contract lives here, framework-free, so the four source modules do not import
// `pilot_register`. The EntityManager is a type parameter: this package knows no ORM.
import { calendarDateInZone, type CalendarDate } from '#src/calendar-date'
import { addCalendarDays, calendarDaysBetween, zonedInstant } from '#src/recurrence'

/** The roles a sign-in metric is split by (Q-US07: an adult participant is its own role). */
export const USAGE_ROLES = ['club_admin', 'coach', 'guardian', 'participant'] as const
export type UsageRole = (typeof USAGE_ROLES)[number]

/** `rolling`: measured once at the run (sign-ins, accounts); `event`: records of the club day, can be recomputed. */
export type UsageMetricKind = 'rolling' | 'event'

/** The module that owns the records of a metric (its contributor token is `pilotRegisterUsage.<source>`). */
export const USAGE_SOURCES = ['people', 'activities', 'communication', 'payments'] as const
export type UsageSource = (typeof USAGE_SOURCES)[number]

const ROLE_KEYS = [...USAGE_ROLES, 'any'] as const

/** Every metric key of the first version, in display order (the spec's catalogue; `active_players` is not stored). */
export const USAGE_METRIC_KEYS = [
  ...ROLE_KEYS.map((role) => `signins_7d.${role}` as const),
  ...ROLE_KEYS.map((role) => `signins_30d.${role}` as const),
  ...ROLE_KEYS.map((role) => `accounts.${role}` as const),
  'staff_days_since_signin',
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

export type UsageMetricKey = (typeof USAGE_METRIC_KEYS)[number]

const ROLLING_PREFIXES = ['signins_7d.', 'signins_30d.', 'accounts.'] as const

/** Whether `key` is a catalogue key. */
export function isUsageMetricKey(key: unknown): key is UsageMetricKey {
  return typeof key === 'string' && (USAGE_METRIC_KEYS as readonly string[]).includes(key)
}

/** The kind of a catalogue key. */
export function usageMetricKind(key: UsageMetricKey): UsageMetricKind {
  return key === 'staff_days_since_signin' || ROLLING_PREFIXES.some((prefix) => key.startsWith(prefix))
    ? 'rolling'
    : 'event'
}

/** The module that owns a catalogue key. */
export function usageMetricSource(key: UsageMetricKey): UsageSource {
  if (usageMetricKind(key) === 'rolling') return 'people'
  if (key.startsWith('messages.')) return 'communication'
  if (key === 'charges.issued' || key === 'payments.recorded') return 'payments'
  return 'activities'
}

/** The catalogue keys a source module owns, in catalogue order. */
export function usageMetricsOf(source: UsageSource): UsageMetricKey[] {
  return USAGE_METRIC_KEYS.filter((key) => usageMetricSource(key) === source)
}

/** The optional DI token of a source module's contributor. */
export function usageContributorToken(source: UsageSource): `pilotRegisterUsage.${UsageSource}` {
  return `pilotRegisterUsage.${source}`
}

/** The club scope a contributor counts in: always the club's own job scope, never a request's. */
export type UsageClubScope = { readonly tenantId: string; readonly organizationId: string }

/**
 * One count request: the club day (club time zone), the run's instant (the end of every rolling window) and whether
 * rolling metrics are wanted (only for the previous club day; catch-up and backfill ask for event metrics only).
 */
export type UsageCountRequest = {
  readonly day: CalendarDate
  readonly timeZone: string
  readonly measuredAt: Date
  readonly rolling: boolean
}

/** A contributor's answer: catalogue keys it owns → integers ≥ 0. A key it cannot compute is left out (absent). */
export type UsageCounts = Partial<Record<UsageMetricKey, number>>

/** The optional DI service each source module registers as `pilotRegisterUsage.<module>`. */
export type PilotRegisterUsageContributor<Em = unknown> = {
  count(em: Em, scope: UsageClubScope, request: UsageCountRequest): Promise<UsageCounts>
}

/** The instants a club day spans in the club's time zone: `[from, to)`. */
export function usageDayBounds(day: CalendarDate, timeZone: string): { from: Date; to: Date } {
  return { from: zonedInstant(day, '00:00', timeZone), to: zonedInstant(addCalendarDays(day, 1), '00:00', timeZone) }
}

/** Whether a last sign-in falls within the `days` days that end at `measuredAt` (both ends inclusive). */
export function signedInWithin(lastLoginAt: Date | null, measuredAt: Date, days: number): boolean {
  if (!lastLoginAt) return false
  const time = lastLoginAt.getTime()
  return time <= measuredAt.getTime() && time >= measuredAt.getTime() - days * 86_400_000
}

/**
 * `staff_days_since_signin`: whole club days from the latest sign-in to `day` (0 when it was that day or later);
 * null when nobody ever signed in.
 */
export function daysSinceSignIn(lastLoginAt: Date | null, day: CalendarDate, timeZone: string): number | null {
  if (!lastLoginAt) return null
  return Math.max(0, calendarDaysBetween(calendarDateInZone(lastLoginAt, timeZone), day))
}
