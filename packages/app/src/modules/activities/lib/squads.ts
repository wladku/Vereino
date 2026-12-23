// The match call-up's pure rules (match call-up spec `.ai/specs/2026-12-22-vereino-match-call-up.md`, *Domain
// Vocabulary and Business Rules*, DD-SQ04, DD-SQ06; phase 1, #1927): which sessions take a squad, the change window,
// the size and candidate checks of a send, the added/removed diff and the "called up" status of a person.

/** The activity types played with a squad (Q-SQ05): a match, a sparring and a tournament. */
export const SQUAD_ACTIVITY_TYPES: readonly string[] = ['match', 'sparring', 'tournament']

/** At most this many members in one squad (larger than any roster in the pilot data). */
export const SQUAD_MAX_MEMBERS = 60

export function isSquadActivityType(type: string | null | undefined): boolean {
  return typeof type === 'string' && SQUAD_ACTIVITY_TYPES.includes(type)
}

export type SquadSession = { status: string; startAt: Date }

/** A squad can be sent or changed while the session is planned and has not started. */
export function squadClosed(session: SquadSession, now: Date): boolean {
  return session.status !== 'planned' || now.getTime() >= session.startAt.getTime()
}

export type SquadProblem =
  | { code: 'squad_not_allowed' }
  | { code: 'squad_empty' }
  | { code: 'squad_too_large' }
  | { code: 'squad_closed' }
  | { code: 'squad_person_not_candidate'; personIds: string[] }

/**
 * The first problem of a send, in the order the route answers them: the session type, the change window, the size,
 * then the persons outside the candidates (every one of them, so the picker can name them). Null when it may be sent.
 */
export function squadProblem(input: {
  activityType: string | null | undefined
  session: SquadSession
  personIds: readonly string[]
  candidateIds: ReadonlySet<string>
  now: Date
}): SquadProblem | null {
  if (!isSquadActivityType(input.activityType)) return { code: 'squad_not_allowed' }
  if (squadClosed(input.session, input.now)) return { code: 'squad_closed' }
  const unique = uniqueIds(input.personIds)
  if (unique.length === 0) return { code: 'squad_empty' }
  if (unique.length > SQUAD_MAX_MEMBERS) return { code: 'squad_too_large' }
  const outside = unique.filter((id) => !input.candidateIds.has(id))
  if (outside.length > 0) return { code: 'squad_person_not_candidate', personIds: outside }
  return null
}

/** The ids once each, in their first order. */
export function uniqueIds(ids: readonly string[]): string[] {
  return [...new Set(ids)]
}

/** Who a send adds and removes against the squad before it (none before: every member is added). */
export function squadDiff(before: readonly string[], after: readonly string[]): { added: string[]; removed: string[] } {
  const was = new Set(before)
  const now = new Set(after)
  return {
    added: uniqueIds(after).filter((id) => !was.has(id)),
    removed: uniqueIds(before).filter((id) => !now.has(id)),
  }
}

/**
 * Whether a send changes nothing: the same members as the squad it replaces. The client disables its button then; the
 * command still accepts it (a no-op send moves the version and notifies nobody).
 */
export function sameMembers(before: readonly string[], after: readonly string[]): boolean {
  const diff = squadDiff(before, after)
  return diff.added.length === 0 && diff.removed.length === 0
}

/**
 * "Called up" of one person on one session (DD-SQ04): null when the session takes no squad or none was sent (the whole
 * group, as before); otherwise whether the person is a member who is still on the roster.
 */
export function calledUpStatus(input: {
  activityType: string | null | undefined
  members: ReadonlySet<string> | null | undefined
  personId: string
  onRoster: boolean
}): boolean | null {
  if (!isSquadActivityType(input.activityType) || !input.members) return null
  return input.onRoster && input.members.has(input.personId)
}

/** The called-up participants of a session: the roster's, narrowed by a sent squad (none sent: the whole roster). */
export function calledUpAmong(
  rosterParticipantIds: readonly string[],
  members: ReadonlySet<string> | null | undefined,
): string[] {
  if (!members) return [...rosterParticipantIds]
  return rosterParticipantIds.filter((id) => members.has(id))
}

/** Whether the version a client sent matches the squad it replaces (none yet: the client must send null). */
export function squadVersionMatches(current: Date | null, expected: string | null | undefined): boolean {
  if (current === null) return expected === null || expected === undefined
  if (typeof expected !== 'string') return false
  const parsed = Date.parse(expected)
  return Number.isFinite(parsed) && parsed === current.getTime()
}
