// The public sign-up block of an open event (open tournaments spec REQ-OE02, P-OE1, BR-OE4, BR-OE6, REQ-OE10; #1111):
// whether sign-up is open, closed or the event cancelled, and whether a category is full. Pure; the board route reads
// the rows and the club event facts. The block says "full" without counts (Q-OE05).

export type SignupState = 'open' | 'closed' | 'cancelled'

export type SignupFacts = {
  signupEnabled: boolean
  signupClosesAt: Date | null
  cancelledAt: Date | null
}

export type BoardEventFacts = { isPublic: boolean; status: string }

/**
 * `cancelled` when the club event is cancelled; `open` while sign-up is on, the event public and the deadline ahead;
 * `closed` otherwise (REQ-OE10).
 */
export function signupState(open: SignupFacts, event: BoardEventFacts, now: Date): SignupState {
  if (event.status === 'cancelled' || open.cancelledAt) return 'cancelled'
  if (!open.signupEnabled || !event.isPublic || !open.signupClosesAt) return 'closed'
  return now < open.signupClosesAt ? 'open' : 'closed'
}

/** BR-OE4: full when places are set and the accepted entries reach them. */
export function categoryFull(places: number | null, taken: number): boolean {
  return places !== null && taken >= places
}
