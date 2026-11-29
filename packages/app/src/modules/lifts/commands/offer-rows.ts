// Offer rows shared by the `lifts` commands (parent lifts spec REQ-LF03, LF-D09; #922): the pickup time rule, a new
// open offer, and the requests an offer that stops gives back. No command registration here.
import type { EntityManager } from '@mikro-orm/postgresql'
import { zonedInstant } from '@vereino/core'
import { liftsErrors } from '../api/errors'
import { LiftOffer, LiftRequest } from '../data/entities'
import type { CallerView } from '../lib/circle'
import { blankToNull, pickupTimeValid, type Direction } from '../lib/rules'
import type { LiftNotice } from '../services/notify'
import type { SessionContext } from '../services/session'
import type { WriteContext } from './shared'

/** 422 `lifts_pickup_time_invalid` unless the time fits the direction on the session date (club zone). */
export async function assertPickupTime(context: SessionContext, direction: Direction, time: string): Promise<void> {
  const instant = zonedInstant(context.session.occurrenceDate, time, context.timeZone)
  if (!pickupTimeValid(direction, instant, context.session)) return liftsErrors.throw('lifts_pickup_time_invalid')
}

export type NewOfferFields = { seats: number; pickupPlace: string; pickupTime: string; note?: string | null }

/** Creates the driver's open offer for one direction (409 `lifts_offer_exists` when one is open already). */
export async function createOfferRow(
  em: EntityManager,
  write: WriteContext,
  context: SessionContext,
  view: CallerView,
  direction: Direction,
  fields: NewOfferFields,
  pairId: string | null,
): Promise<LiftOffer> {
  await assertPickupTime(context, direction, fields.pickupTime)
  const existing = await em.findOne(
    LiftOffer,
    {
      ...write.scope,
      occurrenceId: context.session.id,
      direction,
      driverPersonId: write.personId,
      status: 'open',
      deletedAt: null,
    },
    { fields: ['id'] },
  )
  if (existing) return liftsErrors.throw('lifts_offer_exists')
  const offer = em.create(LiftOffer, {
    ...write.scope,
    occurrenceId: context.session.id,
    groupId: context.session.groupId,
    sectionId: context.session.sectionId,
    sessionEndAt: new Date(context.session.endAt),
    direction,
    driverPersonId: write.personId,
    driverKind: view.staff ? 'staff' : 'family',
    seats: fields.seats,
    pickupPlace: fields.pickupPlace.trim(),
    pickupTime: fields.pickupTime,
    note: blankToNull(fields.note),
    pairId,
  })
  em.persist(offer)
  return offer
}

/**
 * Returns the requests on an offer that stops (withdrawn by the driver, closed, cancelled): agreed and addressed
 * requests go back to their guardian (`returned`, LF-D09), proposals on it go back to the circle. The notices of the
 * returned requests; the seats are reset by the caller.
 */
export async function returnRequestsOf(
  em: EntityManager,
  scope: WriteContext['scope'],
  offer: LiftOffer,
  now: Date,
): Promise<LiftNotice[]> {
  const requests = await em.find(LiftRequest, {
    ...scope,
    deletedAt: null,
    $or: [
      { offerId: offer.id, status: 'agreed' },
      { targetOfferId: offer.id, status: 'open', audience: 'offer' },
      { proposedOfferId: offer.id, status: 'proposed' },
    ],
  })
  const notices: LiftNotice[] = []
  for (const request of requests) {
    const proposal = request.status === 'proposed'
    request.status = 'open'
    request.audience = proposal ? 'circle' : 'returned'
    request.offerId = null
    request.targetOfferId = null
    request.proposedOfferId = null
    request.needsConfirmation = false
    request.driverConfirmedAt = null
    request.guardianConfirmedAt = null
    request.decidedAt = now
    request.decidedByPersonId = offer.driverPersonId
    request.updatedAt = now
    notices.push({
      kind: proposal ? 'withdrawn' : 'returned',
      recipients: [request.requesterPersonId],
      sourceId: request.id,
      version: now,
      direction: request.direction,
    })
  }
  return notices
}
