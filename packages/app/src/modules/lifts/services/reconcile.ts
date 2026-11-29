// The system reconciliations of `lifts` (parent lifts spec REQ-LF01, REQ-LF02, REQ-LF07, REQ-LF13; #922): ending
// requests and offers with a notice to both sides, closing everything while lifts are off, and ending the participation
// of a person who withdrew the consent or leaves the club. Used by the system commands and the departure contributor;
// the caller owns the transaction and publishes the enqueued notices after the commit.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { LiftOffer, LiftPassenger, LiftRequest } from '../data/entities'
import { adjustSeatsTaken } from '../data/queries'
import type { LiftsNoticeKind } from '../emails/templates'
import type { OfferStatus, RequestStatus } from '../lib/rules'
import { returnRequestsOf } from '../commands/offer-rows'
import { clubLiftsSettings, sessionFacts, type LiftsScope } from './directory'
import { enqueueNotices, type LiftNotice } from './notify'

/** The two sides of each request: the requester and the agreed (or addressed/proposed) driver. */
export async function sidesOf(
  em: EntityManager,
  scope: LiftsScope,
  requests: readonly LiftRequest[],
): Promise<Map<string, string[]>> {
  const offerIds = [
    ...new Set(
      requests.flatMap((row) =>
        [row.offerId, row.targetOfferId, row.proposedOfferId].filter((id): id is string => !!id),
      ),
    ),
  ]
  const offers =
    offerIds.length > 0
      ? await em.find(LiftOffer, { ...scope, id: { $in: offerIds } }, { fields: ['id', 'driverPersonId'] })
      : []
  const drivers = new Map(offers.map((offer) => [offer.id, offer.driverPersonId]))
  return new Map(
    requests.map((row) => {
      const offerId = row.offerId ?? row.targetOfferId ?? row.proposedOfferId
      const driver = offerId ? drivers.get(offerId) : undefined
      return [row.id, driver ? [row.requesterPersonId, driver] : [row.requesterPersonId]]
    }),
  )
}

/**
 * Ends every listed request with `status` (inactive passengers) and every listed offer with `offerStatus`; the notices
 * of `kind` go to both sides of each request and to each offer's driver, grouped per session.
 */
export async function endAll(
  em: EntityManager,
  scope: LiftsScope,
  requests: readonly LiftRequest[],
  offers: readonly LiftOffer[],
  status: RequestStatus,
  offerStatus: OfferStatus,
  kind: LiftsNoticeKind,
  now: Date,
): Promise<Map<string, LiftNotice[]>> {
  const sides = await sidesOf(em, scope, requests)
  const bySession = new Map<string, LiftNotice[]>()
  const add = (occurrenceId: string, item: LiftNotice) =>
    bySession.set(occurrenceId, [...(bySession.get(occurrenceId) ?? []), item])
  for (const request of requests) {
    request.status = status
    request.needsConfirmation = false
    request.updatedAt = now
    add(request.occurrenceId, {
      kind,
      recipients: sides.get(request.id) ?? [],
      sourceId: request.id,
      version: now,
      direction: request.direction,
    })
  }
  const requestIds = requests.map((row) => row.id)
  if (requestIds.length > 0) {
    for (const row of await em.find(LiftPassenger, { ...scope, requestId: { $in: requestIds }, active: true })) {
      row.active = false
    }
  }
  for (const offer of offers) {
    offer.status = offerStatus
    offer.seatsTaken = 0
    offer.updatedAt = now
    add(offer.occurrenceId, {
      kind,
      recipients: [offer.driverPersonId],
      sourceId: offer.id,
      version: now,
      direction: offer.direction,
    })
  }
  return bySession
}

/** Enqueues the grouped notices with each session's facts (a session no longer known gets none). */
export async function enqueueBySession(
  container: AwilixContainer,
  em: EntityManager,
  scope: LiftsScope,
  bySession: Map<string, LiftNotice[]>,
): Promise<string[]> {
  if (bySession.size === 0) return []
  const { timeZone } = await clubLiftsSettings(container, scope, em)
  const sessions = await sessionFacts(container, scope, [...bySession.keys()], em)
  const ids: string[] = []
  for (const [occurrenceId, notices] of bySession) {
    const session = sessions.get(occurrenceId)
    if (!session) continue
    // Recipients of the same session and kind are merged: one dispatch per record keeps the replay idempotent.
    ids.push(
      ...(await enqueueNotices(
        em,
        { container, scope, session, timeZone, actor: { userId: null, actingRole: 'system', personId: null } },
        notices,
      )),
    )
  }
  return ids
}

export const ACTIVE: RequestStatus[] = ['open', 'proposed', 'agreed']

/** REQ-LF01, LF-D08: while lifts are off, every open offer and request is closed and every future lift cancelled. */
export async function closeWhileDisabled(
  container: AwilixContainer,
  em: EntityManager,
  scope: LiftsScope,
  now: Date,
): Promise<{ counts: Record<string, number>; bySession: Map<string, LiftNotice[]> }> {
  const { enabled } = await clubLiftsSettings(container, scope, em)
  if (enabled) return { counts: { requests: 0, offers: 0 }, bySession: new Map() }
  const requests = await em.find(LiftRequest, {
    ...scope,
    deletedAt: null,
    status: { $in: ACTIVE },
    sessionEndAt: { $gt: now },
  })
  const offers = await em.find(LiftOffer, { ...scope, deletedAt: null, status: 'open', sessionEndAt: { $gt: now } })
  const bySession = await endAll(em, scope, requests, offers, 'closed', 'closed', 'disabled', now)
  return { counts: { requests: requests.length, offers: offers.length }, bySession }
}

/**
 * REQ-LF02: the person withdrew `joinLifts` — their open offers are withdrawn (the requests on them go back to their
 * guardians) and their own future requests and lifts are closed, with a notice to the other side.
 */
export async function endParticipation(
  em: EntityManager,
  scope: LiftsScope,
  personId: string,
  now: Date,
  status: RequestStatus = 'closed',
): Promise<{ counts: Record<string, number>; bySession: Map<string, LiftNotice[]> }> {
  const offers = await em.find(LiftOffer, {
    ...scope,
    driverPersonId: personId,
    status: 'open',
    deletedAt: null,
    sessionEndAt: { $gt: now },
  })
  const bySession = new Map<string, LiftNotice[]>()
  const add = (occurrenceId: string, items: LiftNotice[]) =>
    bySession.set(occurrenceId, [...(bySession.get(occurrenceId) ?? []), ...items])
  for (const offer of offers) {
    add(offer.occurrenceId, await returnRequestsOf(em, scope, offer, now))
    offer.status = 'withdrawn'
    offer.seatsTaken = 0
    offer.updatedAt = now
  }
  const requests = await em.find(LiftRequest, {
    ...scope,
    requesterPersonId: personId,
    status: { $in: ACTIVE },
    deletedAt: null,
    sessionEndAt: { $gt: now },
  })
  // Seats held by the person's agreed lifts are freed on their offers.
  for (const request of requests.filter((row) => row.status === 'agreed' && row.offerId)) {
    const count = await em.count(LiftPassenger, { ...scope, requestId: request.id, active: true })
    const offer = await em.findOne(LiftOffer, { ...scope, id: request.offerId as string }, { fields: ['id', 'status'] })
    if (offer && offer.status === 'open') await adjustSeatsTaken(em, scope, offer.id, -count)
  }
  const ended = await endAll(em, scope, requests, [], status, 'withdrawn', 'ended', now)
  for (const [occurrenceId, items] of ended) {
    // The person withdrew: only the other side hears of it.
    add(
      occurrenceId,
      items.map((item) => ({ ...item, recipients: item.recipients.filter((id) => id !== personId) })),
    )
  }
  return { counts: { offers: offers.length, requests: requests.length }, bySession }
}
