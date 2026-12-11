// The rolling sign-in metrics of the operator usage statistics (operator usage statistics spec *Domain Vocabulary* →
// Metric catalogue, DD-US02, DD-US05; #1396): folds the users of each role on the club day and the active users' last
// sign-ins into the integers `people` contributes (`services/usage-contributor.ts`). Only counts leave: no id, no
// name, no date.
import { calendarDateInZone, calendarDaysBetween, type CalendarDate, type UsageCounts } from '@vereino/core'

/** The roles a person holds on the day; `any` is every active user of the club. */
export const USAGE_PERSON_ROLES = ['club_admin', 'coach', 'guardian', 'participant'] as const
export type UsagePersonRole = (typeof USAGE_PERSON_ROLES)[number]

/** The rolling windows, in days, that end at the run's instant. */
export const SIGN_IN_WINDOWS = [7, 30] as const

const DAY_MS = 24 * 60 * 60 * 1000

/** Staff: a club administrator, a coach or an assistant (the catalogue's "Staff"). */
export const STAFF_USAGE_ROLES: readonly UsagePersonRole[] = ['club_admin', 'coach']

export type SignInFoldInput = {
  /**
   * The user ids of each role on the day; a role left out (its module is switched off) leaves its keys out, a role
   * with no users counts 0.
   */
  roleUsers: Partial<Record<UsagePersonRole, readonly string[]>>
  /** Every active user of the club with its last sign-in (null: never signed in). */
  activeUsers: ReadonlyMap<string, Date | null>
  /** The run's instant: the rolling windows end here. */
  runAt: Date
  /** The club day measured. */
  day: CalendarDate
  timeZone: string
}

/** Whether `lastSignInAt` is within the `days` before `runAt` (inclusive bound). */
export function signedInWithin(lastSignInAt: Date | null | undefined, runAt: Date, days: number): boolean {
  if (!lastSignInAt) return false
  return lastSignInAt.getTime() >= runAt.getTime() - days * DAY_MS
}

/** The distinct active users among `userIds`, and how many of them signed in within each window. */
function countRole(
  prefix: string,
  userIds: Iterable<string>,
  activeUsers: ReadonlyMap<string, Date | null>,
  runAt: Date,
): Record<string, number> {
  const active = new Set<string>()
  for (const userId of userIds) if (activeUsers.has(userId)) active.add(userId)
  const counts: Record<string, number> = { [`accounts.${prefix}`]: active.size }
  for (const days of SIGN_IN_WINDOWS) {
    let signedIn = 0
    for (const userId of active) if (signedInWithin(activeUsers.get(userId), runAt, days)) signedIn += 1
    counts[`signins_${String(days)}d.${prefix}`] = signedIn
  }
  return counts
}

/**
 * Whole club days from the latest sign-in of any active staff user to `day`, clamped at 0; null when no staff user
 * ever signed in (the metric is then absent).
 */
export function staffDaysSinceSignIn(
  staffUserIds: Iterable<string>,
  activeUsers: ReadonlyMap<string, Date | null>,
  day: CalendarDate,
  timeZone: string,
): number | null {
  let latest: Date | null = null
  for (const userId of staffUserIds) {
    const at = activeUsers.get(userId)
    if (at && (!latest || at.getTime() > latest.getTime())) latest = at
  }
  if (!latest) return null
  return Math.max(0, calendarDaysBetween(calendarDateInZone(latest, timeZone), day))
}

/** The rolling metrics `people` owns, for the roles it could resolve. */
export function foldSignInCounts(input: SignInFoldInput): UsageCounts {
  const { roleUsers, activeUsers, runAt, day, timeZone } = input
  const counts: Record<string, number> = {}
  for (const role of USAGE_PERSON_ROLES) {
    const users = roleUsers[role]
    if (users) Object.assign(counts, countRole(role, users, activeUsers, runAt))
  }
  Object.assign(counts, countRole('any', activeUsers.keys(), activeUsers, runAt))
  const staff = STAFF_USAGE_ROLES.flatMap((role) => roleUsers[role] ?? [])
  const days = staffDaysSinceSignIn(staff, activeUsers, day, timeZone)
  if (days !== null) counts.staff_days_since_signin = days
  return counts
}
