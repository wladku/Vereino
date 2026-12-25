// The `people` milestones of a club's first steps (#1950). Pure: `services/milestones-contributor.ts` reads the rows in
// the club's scope (soft-deleted and anonymised ones included) and this folds them; every row carries the scope it was
// read in and a row of another club is never folded. Only instants leave, never a name or an id.
//
// - `first_admin_signin` (approximate): for each `club_admin` grant, the earliest trace of activity of the grantee's
//   user on or after the grant's start (an action log entry by the user as actor, an accepted consent, a kept session),
//   else the user's last sign-in when it is on or after the start; the earliest over all grants.
// - `first_coach_invited` (exact): the earliest coach period recorded (a `coach` role assignment, or a `coach` or
//   `assistant` group membership) or invitation link issued for a person who holds a coach period (a staff link).
// - `first_coach_signin` (approximate): as for the administrator, on the coach periods.
// - `first_family` (exact): the earliest committed person import, guardianship, or invitation link issued for a person
//   who is a guardian (a guardian link).
//
// A role's start is the later of its first day (00:00 in the club's time zone) and the moment it was recorded: a trace
// from before the role started never counts.
import {
  clubMilestonesOf,
  earliestInScope,
  earliestInstant,
  inClubScope,
  laterInstant,
  zonedInstant,
  type CalendarDate,
  type ClubMilestoneKey,
  type ClubMilestones,
  type MilestoneInstant,
  type ScopedEvidence,
} from '@vereino/core'

type Scope = { tenantId: string; organizationId: string }

/** A role period of a person: a `club_admin` grant, a `coach` role assignment or a coach group membership. */
export type RolePeriodEvidence = ScopedEvidence & {
  personId: string
  validFrom: CalendarDate
  createdAt: Date | string
}

/** A person with the platform user linked to it (null once anonymised or never invited). */
export type PersonUserEvidence = ScopedEvidence & { personId: string; userId: string | null }

/**
 * A trace of a user, with the scope of the user's account: `activity` (an action log entry, an accepted consent, a
 * kept session) or `last_login` (the account's last sign-in, counted only without an activity trace).
 */
export type UserTraceEvidence = ScopedEvidence & {
  userId: string
  kind: 'activity' | 'last_login'
  at: MilestoneInstant
}

/** An invitation link issued for a person. */
export type InvitationLinkEvidence = ScopedEvidence & { personId: string; createdAt: Date | string }

/** A committed person import. */
export type PersonImportEvidence = ScopedEvidence & { committedAt: MilestoneInstant }

/** A guardianship: its guardian and when it was recorded. */
export type GuardianshipEvidence = ScopedEvidence & { guardianPersonId: string; createdAt: Date | string }

export type PeopleMilestoneFacts = {
  timeZone: string
  adminGrants: readonly RolePeriodEvidence[]
  /** `coach` role assignments and, with `groups`, coach or assistant group memberships. */
  coachPeriods: readonly RolePeriodEvidence[]
  persons: readonly PersonUserEvidence[]
  traces: readonly UserTraceEvidence[]
  invitationLinks: readonly InvitationLinkEvidence[]
  imports: readonly PersonImportEvidence[]
  guardianships: readonly GuardianshipEvidence[]
}

/** The start of a role period: the later of its first day at 00:00 in the club's time zone and its recording. */
export function roleStart(period: Pick<RolePeriodEvidence, 'validFrom' | 'createdAt'>, timeZone: string): Date {
  return laterInstant(zonedInstant(period.validFrom, '00:00', timeZone), new Date(period.createdAt))
}

/** The earliest trace of `userId` on or after `since`: an activity trace, else the last sign-in. */
function firstTraceSince(traces: readonly UserTraceEvidence[], userId: string, since: Date): Date | null {
  const own = traces.filter((trace) => trace.userId === userId)
  const after = (kind: UserTraceEvidence['kind']) =>
    earliestInstant(
      own
        .filter((trace) => trace.kind === kind)
        .map((trace) => trace.at)
        .filter((at) => new Date(at as Date | string).getTime() >= since.getTime()),
    )
  return after('activity') ?? after('last_login')
}

/** The earliest sign-in (read back from traces) of a holder of any of `periods` after that period started. */
export function firstSignInOf(
  periods: readonly RolePeriodEvidence[],
  facts: Pick<PeopleMilestoneFacts, 'timeZone' | 'persons' | 'traces'>,
  scope: Scope,
): Date | null {
  const users = new Map<string, string>()
  for (const person of facts.persons) {
    if (inClubScope(person, scope) && person.userId) users.set(person.personId, person.userId)
  }
  const traces = facts.traces.filter((trace) => inClubScope(trace, scope))
  const signIns: Date[] = []
  for (const period of periods) {
    if (!inClubScope(period, scope)) continue
    const userId = users.get(period.personId)
    if (!userId) continue
    const signIn = firstTraceSince(traces, userId, roleStart(period, facts.timeZone))
    if (signIn) signIns.push(signIn)
  }
  return earliestInstant(signIns)
}

/** The persons of `scope` among `personIds`, as a set. */
function personSet(rows: Iterable<ScopedEvidence & { personId: string }>, scope: Scope): Set<string> {
  const persons = new Set<string>()
  for (const row of rows) if (inClubScope(row, scope)) persons.add(row.personId)
  return persons
}

export function peopleMilestones(
  facts: PeopleMilestoneFacts,
  scope: Scope,
  keys: readonly ClubMilestoneKey[],
): ClubMilestones {
  const coaches = personSet(facts.coachPeriods, scope)
  const guardians = personSet(
    facts.guardianships.map((row) => ({ ...row, personId: row.guardianPersonId })),
    scope,
  )
  const linksOf = (persons: Set<string>) => facts.invitationLinks.filter((link) => persons.has(link.personId))
  return clubMilestonesOf('people', keys, {
    first_admin_signin: firstSignInOf(facts.adminGrants, facts, scope),
    first_coach_invited: earliestInstant([
      earliestInScope(facts.coachPeriods, scope, (row) => row.createdAt),
      earliestInScope(linksOf(coaches), scope, (row) => row.createdAt),
    ]),
    first_coach_signin: firstSignInOf(facts.coachPeriods, facts, scope),
    first_family: earliestInstant([
      earliestInScope(facts.imports, scope, (row) => row.committedAt),
      earliestInScope(facts.guardianships, scope, (row) => row.createdAt),
      earliestInScope(linksOf(guardians), scope, (row) => row.createdAt),
    ]),
  })
}

/**
 * The sign-in milestones a sign-in reaches today: `first_admin_signin` for a holder of the club administrator grant,
 * `first_coach_signin` for a holder of a coach period (a `coach` role assignment or a coach group membership).
 */
export function signInMilestoneKeys(holds: { clubAdmin: boolean; coach: boolean }): ClubMilestoneKey[] {
  const keys: ClubMilestoneKey[] = []
  if (holds.clubAdmin) keys.push('first_admin_signin')
  if (holds.coach) keys.push('first_coach_signin')
  return keys
}
