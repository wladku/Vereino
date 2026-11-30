// The coach's transport view of a session (parent lifts spec M-P5, REQ-LF14, REQ-LF15; #923), over ids only: per
// direction the cars (open offers with the passengers of their agreed lifts), the present participants without a lift
// and the open requests. "Without a lift" for a direction = the participants who count as present (`activities`
// `declaredPresent`) without an agreed request in that direction. A request returned to its family (audience
// `returned`, LF-D09) is not listed as open: nothing of it is published until the guardian chooses; its children
// still count as without a lift. The participants who still owe an attendance answer (`unanswered`, #974) are not
// present, so they are never "without a lift"; the tab and the row badge show them instead of the all-clear
// (`withoutLiftState`).
import { DIRECTIONS, freeSeats, type Direction } from './rules'

export type TransportOffer = {
  id: string
  direction: Direction
  driverPersonId: string
  driverKind: string
  seats: number
  seatsTaken: number
  pickupTime: string
  status: string
}

export type TransportRequest = {
  id: string
  direction: Direction
  requesterPersonId: string
  status: string
  audience: string
  offerId: string | null
  needsConfirmation: boolean
}

export type TransportFacts = {
  offers: readonly TransportOffer[]
  requests: readonly TransportRequest[]
  /** The passengers of each request, by request id. */
  passengers: ReadonlyMap<string, readonly string[]>
  /** The participants who count as present on the session. */
  present: ReadonlySet<string>
}

export type TransportCar = {
  offerId: string
  driverPersonId: string
  driverKind: string
  seats: number
  freeSeats: number
  pickupTime: string
  /** The agreed lifts on the offer; `needsConfirmation` after a move (Q-LF09: flagged in the Transport tab too). */
  lifts: { requestId: string; passengerIds: string[]; needsConfirmation: boolean }[]
}

export type TransportOpenRequest = {
  requestId: string
  requesterPersonId: string
  passengerIds: string[]
  status: string
}

export type DirectionTransport = {
  cars: TransportCar[]
  /** Present participants without an agreed lift in the direction. */
  withoutLift: string[]
  openRequests: TransportOpenRequest[]
}

/** Whether a request is listed as open in the Transport tab: waiting for a driver or for the guardian's answer. */
export function listedAsOpen(request: Pick<TransportRequest, 'status' | 'audience'>): boolean {
  if (request.status === 'proposed') return true
  return request.status === 'open' && request.audience !== 'returned'
}

/** The children with an agreed lift in a direction. */
function carried(facts: TransportFacts, direction: Direction): Set<string> {
  const ids = new Set<string>()
  for (const request of facts.requests) {
    if (request.direction !== direction || request.status !== 'agreed') continue
    for (const id of facts.passengers.get(request.id) ?? []) ids.add(id)
  }
  return ids
}

function withoutLiftOf(facts: TransportFacts, direction: Direction): string[] {
  const riding = carried(facts, direction)
  return [...facts.present].filter((id) => !riding.has(id))
}

export function transportOf(facts: TransportFacts): Record<Direction, DirectionTransport> {
  const result = {} as Record<Direction, DirectionTransport>
  for (const direction of DIRECTIONS) {
    const cars = facts.offers
      .filter((offer) => offer.direction === direction && offer.status === 'open')
      .map((offer): TransportCar => ({
        offerId: offer.id,
        driverPersonId: offer.driverPersonId,
        driverKind: offer.driverKind,
        seats: offer.seats,
        freeSeats: freeSeats(offer.seats, offer.seatsTaken),
        pickupTime: offer.pickupTime,
        lifts: facts.requests
          .filter((request) => request.status === 'agreed' && request.offerId === offer.id)
          .map((request) => ({
            requestId: request.id,
            passengerIds: [...(facts.passengers.get(request.id) ?? [])],
            needsConfirmation: request.needsConfirmation,
          })),
      }))
    const openRequests = facts.requests
      .filter((request) => request.direction === direction && listedAsOpen(request))
      .map((request) => ({
        requestId: request.id,
        requesterPersonId: request.requesterPersonId,
        passengerIds: [...(facts.passengers.get(request.id) ?? [])],
        status: request.status,
      }))
    result[direction] = { cars, withoutLift: withoutLiftOf(facts, direction), openRequests }
  }
  return result
}

export type WithoutLiftCount = Record<Direction, number> & {
  /** Present participants without a lift in at least one direction (the row badge's number). */
  children: number
}

/** REQ-LF15: how many present participants have no lift, per direction and in either direction. */
export function withoutLiftCount(facts: TransportFacts): WithoutLiftCount {
  const to = withoutLiftOf(facts, 'to')
  const from = withoutLiftOf(facts, 'from')
  return { to: to.length, from: from.length, children: new Set([...to, ...from]).size }
}

/**
 * What the "Without a lift" block of a direction says (#974): the names when someone present has no lift; else the
 * all-clear only when at least one child is present and nobody still owes an attendance answer; "covered so far" when
 * the present children ride but some have not answered; "nobody confirmed" when nobody is present and some have not
 * answered; "nobody present" otherwise.
 */
export type WithoutLiftState = 'missing' | 'all_covered' | 'covered_so_far' | 'nobody_confirmed' | 'nobody_present'

export function withoutLiftState(withoutLift: number, present: number, unanswered: number): WithoutLiftState {
  if (withoutLift > 0) return 'missing'
  if (present === 0) return unanswered > 0 ? 'nobody_confirmed' : 'nobody_present'
  return unanswered > 0 ? 'covered_so_far' : 'all_covered'
}
