// Pure rules of `lifts` (parent lifts spec *Domain Vocabulary and Business Rules*; #922): directions, statuses, the
// request transition table, seat arithmetic, the session's open window, pickup times, the retention cutoff, the
// children's short names and the dispatch idempotency keys. Time is a parameter (engineering standards S3.5).

export const DIRECTIONS = ['to', 'from'] as const
export type Direction = (typeof DIRECTIONS)[number]

/** "Both" exists only in the offer sheet: it creates one offer per direction. */
export const OFFER_DIRECTIONS = ['to', 'from', 'both'] as const
export type OfferDirection = (typeof OFFER_DIRECTIONS)[number]

export const OFFER_STATUSES = ['open', 'withdrawn', 'closed', 'cancelled'] as const
export type OfferStatus = (typeof OFFER_STATUSES)[number]

export const REQUEST_STATUSES = ['open', 'proposed', 'agreed', 'withdrawn', 'closed', 'cancelled'] as const
export type RequestStatus = (typeof REQUEST_STATUSES)[number]

/** Who sees an `open` request: that driver only, the circle, or only the requester's family (LF-D09). */
export const AUDIENCES = ['offer', 'circle', 'returned'] as const
export type Audience = (typeof AUDIENCES)[number]

export const DRIVER_KINDS = ['family', 'staff'] as const
export type DriverKind = (typeof DRIVER_KINDS)[number]

/** The statuses that hold a child's one request or lift per session and direction. */
export const ACTIVE_REQUEST_STATUSES: readonly RequestStatus[] = ['open', 'proposed', 'agreed']

export const SEATS_MIN = 1
export const SEATS_MAX = 8
export const PICKUP_PLACE_MAX = 80
export const NOTE_MAX = 200
/** Days after a session's end before its lifts are deleted (REQ-LF07). */
export const RETENTION_DAYS = 30
/** A `from` pickup may start this long before the session's end. */
export const FROM_PICKUP_LEAD_MINUTES = 30
/** At most this many sessions per counts read. */
export const MAX_COUNT_IDS = 100

export function isActiveStatus(status: string): boolean {
  return (ACTIVE_REQUEST_STATUSES as readonly string[]).includes(status)
}

/** The directions an offer sheet's choice creates. */
export function offerDirections(direction: OfferDirection): Direction[] {
  return direction === 'both' ? ['to', 'from'] : [direction]
}

export type RequestAction =
  'accept' | 'decline' | 'propose' | 'acceptProposal' | 'declineProposal' | 'withdraw' | 'end' | 'confirm' | 'send'

type TransitionRule = { from: readonly RequestStatus[]; audiences?: readonly Audience[] }

/** The states each request action starts from (vocabulary *Request status*); anything else is `lifts_invalid_transition`. */
export const REQUEST_TRANSITIONS: Readonly<Record<RequestAction, TransitionRule>> = {
  accept: { from: ['open'], audiences: ['offer'] },
  decline: { from: ['open'], audiences: ['offer'] },
  propose: { from: ['open'], audiences: ['circle'] },
  acceptProposal: { from: ['proposed'] },
  declineProposal: { from: ['proposed'] },
  withdraw: { from: ['open', 'proposed', 'agreed'] },
  end: { from: ['agreed'] },
  confirm: { from: ['agreed'] },
  send: { from: ['open'], audiences: ['returned'] },
}

export function transitionAllowed(action: RequestAction, status: string, audience: string | null): boolean {
  const rule = REQUEST_TRANSITIONS[action]
  if (!(rule.from as readonly string[]).includes(status)) return false
  if (!rule.audiences) return true
  return audience !== null && (rule.audiences as readonly string[]).includes(audience)
}

export function freeSeats(seats: number, taken: number): number {
  return Math.max(0, seats - taken)
}

/** Whether `passengers` children fit into the free seats (a request is accepted whole). */
export function seatsFit(seats: number, taken: number, passengers: number): boolean {
  return passengers > 0 && freeSeats(seats, taken) >= passengers
}

/** Seats may change only within 1–8 and never below the seats taken. */
export function seatsProblem(seats: number, taken: number): 'lifts_seats_below_taken' | null {
  return seats < taken ? 'lifts_seats_below_taken' : null
}

/** Open for lifts (vocabulary *Open session*): planned and not started yet (LF-D07). */
export function sessionOpen(session: { status: string; startAt: string | Date }, now: Date): boolean {
  return session.status === 'planned' && now.getTime() < new Date(session.startAt).getTime()
}

/**
 * The pickup time rule: for `to` before the session's start; for `from` at or after its end minus 30 minutes. The
 * instant is the time of day on the session date in the club zone, computed by the caller.
 */
export function pickupTimeValid(
  direction: Direction,
  pickup: Date,
  session: { startAt: string | Date; endAt: string | Date },
): boolean {
  if (direction === 'to') return pickup.getTime() < new Date(session.startAt).getTime()
  return pickup.getTime() >= new Date(session.endAt).getTime() - FROM_PICKUP_LEAD_MINUTES * 60_000
}

/** Rows of sessions that ended before this instant are deleted (REQ-LF07). */
export function purgeCutoff(now: Date): Date {
  return new Date(now.getTime() - RETENTION_DAYS * 24 * 3_600_000)
}

/** A child's name before agreement: the first name and the initial of the last name ("Anna K."; REQ-LF06). */
export function shortName(firstName: string, lastName: string): string {
  const first = firstName.trim().replace(/\s+/g, ' ')
  const initial = lastName.trim().charAt(0)
  if (!first) return initial ? `${initial.toUpperCase()}.` : '—'
  return initial ? `${first} ${initial.toUpperCase()}.` : first
}

/** A full display name, whitespace collapsed. */
export function displayName(firstName: string, lastName: string): string {
  return `${firstName} ${lastName}`.trim().replace(/\s+/g, ' ') || '—'
}

/** The dispatch idempotency key of a notification (spec *Proposed Solution* 9). */
export function notificationKey(event: string, id: string, version: Date | string, recipientPersonId: string): string {
  const stamp = typeof version === 'string' ? new Date(version).getTime() : version.getTime()
  return `lifts:${event}:${id}:${String(stamp)}:${recipientPersonId}`
}

/** The anchor of the session page's lifts section (`components/SessionLifts.tsx`). */
export const SESSION_LIFTS_ANCHOR = 'lifts-title'

/** The session page at its lifts section, where a notice's e-mail button ("Open the session") leads (#980). */
export function sessionLiftsPath(occurrenceId: string): string {
  return `/club/occurrences/${occurrenceId}#${SESSION_LIFTS_ANCHOR}`
}

/**
 * Where an in-app notice opens (#980): the session page at its lifts section; the lifts-disabled notice opens Today, as
 * the session page shows no lifts once the club switched them off.
 */
export function noticePath(kind: string, occurrenceId: string): string {
  return kind === 'disabled' ? '/club' : sessionLiftsPath(occurrenceId)
}

/** A trimmed free text, or null when blank. */
export function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

/**
 * The pickup place a request or offer sheet starts with (M-P2; #976): the chosen offer's place, else the session's
 * place for a lift back home ("from"), else empty. The member can still edit it.
 */
export function defaultPickupPlace(
  direction: Direction,
  offerPlace: string | null | undefined,
  sessionPlace: string | null | undefined,
): string {
  if (offerPlace) return offerPlace
  return direction === 'from' && sessionPlace ? sessionPlace : ''
}

/**
 * Whether one of the caller's wards on the roster can still be asked for in a direction (#976): a ward with an active
 * request or lift there is busy, and a second request for them answers 409 `lifts_passenger_taken`.
 */
export function wardsCanAsk(wards: readonly { busy: readonly Direction[] }[], direction: Direction): boolean {
  return wards.some((ward) => !ward.busy.includes(direction))
}
