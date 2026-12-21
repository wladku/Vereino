// The session page `/club/occurrences/[id]` (README M-04; club spec REQ-007; E06-S15 #97) reads one session in up to
// two perspectives: the member's (their own or their wards' declarations) and — for a person who coaches — the coach's
// ("Running the session"). A coach who is also a guardian gets both on their ward's session. Pure: the page passes the
// requested `?as=`, the profile facts and the state of each read.

export type MemberSessionPerspective = 'self' | 'guardian'

/** The staff read of the page: the coach's (`as=coach`) or the section coordinator's (`as=coordinator`, E10-S08). */
export type StaffSessionPerspective = 'coach' | 'coordinator'

export type SessionPerspectives = { member: MemberSessionPerspective | null; staff: StaffSessionPerspective | null }

/**
 * The reads the page makes: the member perspective (`guardian` when asked for, or by default for a guardian; `self`
 * otherwise) and a staff read — the coordinator's when the link asks for `as=coordinator` and the person coordinates
 * (or coordinates without coaching), else the coach's whenever the person coaches, whatever `?as=` names. A staff
 * member with no member side (no wards, no participant membership) makes no member read unless the link asks for one:
 * their own calendar holds no session, so the read could only answer 404 (#483).
 */
export function sessionPerspectives(
  requested: string | null,
  profile: { hasWards: boolean; coaches: boolean; coordinates?: boolean; isParticipant?: boolean },
): SessionPerspectives {
  const coordinator = profile.coordinates === true && (requested === 'coordinator' || !profile.coaches)
  const staff: StaffSessionPerspective | null = coordinator ? 'coordinator' : profile.coaches ? 'coach' : null
  const asked = requested === 'self' || requested === 'guardian'
  if (staff !== null && !asked && !profile.hasWards && profile.isParticipant !== true) return { member: null, staff }
  const member: MemberSessionPerspective =
    requested === 'guardian' || (requested !== 'self' && profile.hasWards) ? 'guardian' : 'self'
  return { member, staff }
}

/** The state of one read: `off` when the page does not make it. */
export type SessionReadState = 'off' | 'loading' | 'error' | 'ok' | 'not_found' | 'forbidden'

export type SessionPageView =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'not_found' }
  | { kind: 'not_yours' }
  | { kind: 'show'; member: boolean; coach: boolean }

/**
 * What the page shows: the session when either read found it (with the blocks of each perspective that did); while
 * a read is still running, loading; a failed read, the error with retry; a coach's refusal, "This is not your
 * session" with none of its data (the J-002 defect); otherwise "not in your calendar".
 */
export function sessionPageView(member: SessionReadState, coach: SessionReadState): SessionPageView {
  if (member === 'ok' || coach === 'ok') return { kind: 'show', member: member === 'ok', coach: coach === 'ok' }
  if (member === 'loading' || coach === 'loading') return { kind: 'loading' }
  if (member === 'error' || coach === 'error') return { kind: 'error' }
  return coach === 'forbidden' ? { kind: 'not_yours' } : { kind: 'not_found' }
}

/**
 * Whether the person coaches a group today (the acting context `coach`): the coach's "New event" creates an event for
 * one of their own groups only, so it is offered only then (E20-S10, #489).
 */
export function coachesAGroup(contexts: readonly string[]): boolean {
  return contexts.includes('coach')
}

/** The staff grants that lead no group by themselves: the club administrator, the treasurer, the facility attendant. */
const STAFF_WITHOUT_GROUP_CONTEXTS: readonly string[] = ['club_admin', 'treasurer', 'facility_operator']

/**
 * Whether a staff user leads no group (#1803): without a `coach` or `coordinator` grant they act in the member
 * context, so Today and the calendar read only their own (and their wards') sessions, never the club's; an empty view
 * then says so instead of reading as "the club has no sessions".
 */
export function staffWithoutGroup(contexts: readonly string[]): boolean {
  if (contexts.includes('coach') || contexts.includes('coordinator')) return false
  return contexts.some((context) => STAFF_WITHOUT_GROUP_CONTEXTS.includes(context))
}

/** Whether the person organises club events (a section coordinator or the club administrator; club events spec). */
export function organizesClubEvents(contexts: readonly string[]): boolean {
  return contexts.includes('coordinator') || contexts.includes('club_admin')
}
