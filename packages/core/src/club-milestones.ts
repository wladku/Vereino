// The milestones of a club's first steps and their contributor contract (#1950): when the club was created, when its
// administrator first signed in, when the first coach was invited and signed in, and when the first group, family,
// session with attendance and payment appeared. Each owning module (`club_core`, `people`, `groups`, `activities`,
// `payments`) registers one optional DI service `clubMilestones.<module>` that reads its own records in the club's
// scope and returns only instants and their precision, never a name or an id. The type lives here, framework-free, so
// the owning modules never import their consumer (and the consumer never imports them): the shape of
// `usage-metrics.ts` (#1396). Inert without a consumer.
import type { UsageClubScope } from '#src/usage-metrics'

/** The milestones, in the order a club usually reaches them. */
export const CLUB_MILESTONE_KEYS = [
  'club_created',
  'first_admin_signin',
  'first_coach_invited',
  'first_coach_signin',
  'first_group',
  'first_family',
  'first_session_with_attendance',
  'first_payment',
] as const
export type ClubMilestoneKey = (typeof CLUB_MILESTONE_KEYS)[number]

/**
 * `exact`: the instant a record was created or a session started; `approximate`: read back from traces of activity
 * (a sign-in milestone found after the fact), so the real instant may be earlier.
 */
export type ClubMilestonePrecision = 'exact' | 'approximate'

export type ClubMilestone = { at: string; precision: ClubMilestonePrecision }

/** What a contributor returns: the milestones it found evidence for; a key without evidence is left out. */
export type ClubMilestones = Partial<Record<ClubMilestoneKey, ClubMilestone>>

/** The owning modules, in the order a consumer asks them. */
export const CLUB_MILESTONE_MODULES = ['club_core', 'people', 'groups', 'activities', 'payments'] as const
export type ClubMilestoneModule = (typeof CLUB_MILESTONE_MODULES)[number]

/** The keys each module owns; a contributor's answer is refused for any other key. */
export const CLUB_MILESTONE_MODULE_KEYS: Readonly<Record<ClubMilestoneModule, readonly ClubMilestoneKey[]>> = {
  club_core: ['club_created'],
  people: ['first_admin_signin', 'first_coach_invited', 'first_coach_signin', 'first_family'],
  groups: ['first_group'],
  activities: ['first_session_with_attendance'],
  payments: ['first_payment'],
}

/** The precision of each key's evidence: the two sign-in milestones are read back from traces. */
export const CLUB_MILESTONE_PRECISION: Readonly<Record<ClubMilestoneKey, ClubMilestonePrecision>> = {
  club_created: 'exact',
  first_admin_signin: 'approximate',
  first_coach_invited: 'exact',
  first_coach_signin: 'approximate',
  first_group: 'exact',
  first_family: 'exact',
  first_session_with_attendance: 'exact',
  first_payment: 'exact',
}

/** The DI token of a module's contributor (`clubMilestones.people`, …). */
export function clubMilestonesToken(module: ClubMilestoneModule): string {
  return `clubMilestones.${module}`
}

/**
 * The optional DI service each owning module registers under `clubMilestonesToken(<module>)`. `earliest` answers only
 * the requested keys its module owns, read from its own records in `scope` (soft-deleted and anonymised ones
 * included). `signInMilestones` (only `people`) names the sign-in milestones a sign-in of `userId` now reaches: the
 * user holds the club administrator grant or a coach role today; a consumer records the sign-in's instant as `exact`.
 */
export type ClubMilestonesContributor<Em = unknown> = {
  earliest(em: Em, scope: UsageClubScope, keys: ClubMilestoneKey[]): Promise<ClubMilestones>
  signInMilestones?(em: Em, scope: UsageClubScope, userId: string): Promise<ClubMilestoneKey[]>
}

const KNOWN = new Set<string>(CLUB_MILESTONE_KEYS)

export function isClubMilestoneKey(key: string): key is ClubMilestoneKey {
  return KNOWN.has(key)
}

/** An evidence instant as a contributor reads it: a `Date`, an ISO string from raw SQL, or nothing. */
export type MilestoneInstant = Date | string | null | undefined

function toTime(value: MilestoneInstant): number | null {
  if (value === null || value === undefined) return null
  const time = (value instanceof Date ? value : new Date(value)).getTime()
  return Number.isNaN(time) ? null : time
}

/** The earliest valid instant among `candidates`, or null when there is none. */
export function earliestInstant(candidates: Iterable<MilestoneInstant>): Date | null {
  let earliest: number | null = null
  for (const candidate of candidates) {
    const time = toTime(candidate)
    if (time !== null && (earliest === null || time < earliest)) earliest = time
  }
  return earliest === null ? null : new Date(earliest)
}

/** A row of evidence with the scope it was read in. */
export type ScopedEvidence = { tenantId: string; organizationId: string }

/** Whether `row` belongs to the club `scope` (a contributor folds no other club's row, whatever its query returned). */
export function inClubScope(row: ScopedEvidence, scope: UsageClubScope): boolean {
  return row.tenantId === scope.tenantId && row.organizationId === scope.organizationId
}

/** The earliest instant `at` picks from the rows of `scope`, or null when there is none. */
export function earliestInScope<R extends ScopedEvidence>(
  rows: Iterable<R>,
  scope: UsageClubScope,
  at: (row: R) => MilestoneInstant,
): Date | null {
  const instants: MilestoneInstant[] = []
  for (const row of rows) if (inClubScope(row, scope)) instants.push(at(row))
  return earliestInstant(instants)
}

/** The later of two instants (the start of a role: its first day and the moment it was recorded). */
export function laterInstant(a: Date, b: Date): Date {
  return a.getTime() >= b.getTime() ? a : b
}

/**
 * The answer of `module` for the requested `keys` from the evidence it found: a requested key the module owns with an
 * instant becomes `{ at, precision }` (precision from the catalogue); other keys and keys without evidence are left out.
 */
export function clubMilestonesOf(
  module: ClubMilestoneModule,
  keys: readonly ClubMilestoneKey[],
  found: Partial<Record<ClubMilestoneKey, Date | null>>,
): ClubMilestones {
  const owned = new Set<ClubMilestoneKey>(CLUB_MILESTONE_MODULE_KEYS[module])
  const milestones: ClubMilestones = {}
  for (const key of keys) {
    const at = found[key]
    if (!owned.has(key) || !at) continue
    milestones[key] = { at: at.toISOString(), precision: CLUB_MILESTONE_PRECISION[key] }
  }
  return milestones
}

/** Whether `keys` asks for at least one of `wanted` (a contributor skips the reads of keys nobody asked for). */
export function asksFor(keys: readonly ClubMilestoneKey[], ...wanted: ClubMilestoneKey[]): boolean {
  return wanted.some((key) => keys.includes(key))
}
