// The sign-in counts of the operator usage statistics (operator usage statistics spec *Metric catalogue* →
// `signins_7d.*`, `signins_30d.*`, `accounts.*`, `staff_days_since_signin`; DD-US05, DD-US06, Q-US07; #1400). Pure:
// the caller reads the persons of each role on the day, their users and the last sign-in of each active account;
// this folds them into integers. A person with several roles counts once in each role and once in `any`; a guardian
// of two children counts once. A role whose holders are unknown (null: the owning module is switched off) is absent.
import {
  USAGE_ROLES,
  daysSinceSignIn,
  signedInWithin,
  type CalendarDate,
  type UsageCounts,
  type UsageRole,
} from '@vereino/core'

export type SignInInput = {
  /** The persons holding each role on the day; null when the role cannot be read (its module is switched off). */
  holders: Readonly<Record<UsageRole, readonly string[] | null>>
  /** Every live person of the club with a user. */
  persons: readonly string[]
  /** person id → user id. */
  userOf: ReadonlyMap<string, string>
  /** The active accounts among those users: user id → last sign-in (null: never). */
  signIns: ReadonlyMap<string, Date | null>
  measuredAt: Date
  day: CalendarDate
  timeZone: string
}

/** The staff roles whose sign-ins decide "gone quiet" (DD-US07). */
const STAFF_ROLES: readonly UsageRole[] = ['club_admin', 'coach']

function activeUsersOf(personIds: readonly string[], input: SignInInput): string[] {
  const users = new Set<string>()
  for (const personId of personIds) {
    const userId = input.userOf.get(personId)
    if (userId && input.signIns.has(userId)) users.add(userId)
  }
  return [...users]
}

function roleCounts(key: UsageRole | 'any', users: readonly string[], input: SignInInput): UsageCounts {
  const last = users.map((userId) => input.signIns.get(userId) ?? null)
  return {
    [`accounts.${key}`]: users.length,
    [`signins_7d.${key}`]: last.filter((at) => signedInWithin(at, input.measuredAt, 7)).length,
    [`signins_30d.${key}`]: last.filter((at) => signedInWithin(at, input.measuredAt, 30)).length,
  }
}

export function signInCounts(input: SignInInput): UsageCounts {
  const counts: UsageCounts = {}
  const staffUsers = new Set<string>()
  for (const role of USAGE_ROLES) {
    const holders = input.holders[role]
    if (holders === null) continue
    const users = activeUsersOf(holders, input)
    Object.assign(counts, roleCounts(role, users, input))
    if (STAFF_ROLES.includes(role)) for (const userId of users) staffUsers.add(userId)
  }
  Object.assign(counts, roleCounts('any', activeUsersOf(input.persons, input), input))
  const latest = [...staffUsers]
    .map((userId) => input.signIns.get(userId) ?? null)
    .reduce<Date | null>((max, at) => (at && (!max || at.getTime() > max.getTime()) ? at : max), null)
  const days = daysSinceSignIn(latest, input.day, input.timeZone)
  if (days !== null) counts.staff_days_since_signin = days
  return counts
}
