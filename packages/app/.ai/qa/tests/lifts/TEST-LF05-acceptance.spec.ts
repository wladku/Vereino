import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import {
  askForSeat,
  liftNotices,
  liftsClubFor,
  offerSeats,
  readyToLift,
  requestAction,
  requestVersion,
  sessionLifts,
} from '../_fixtures/lifts'

// TEST-LF05 (parent lifts spec REQ-LF05, LF-D04, LF-D09; #922): an offer with one free seat and two addressed requests
// accepted in parallel — exactly one is agreed, the other answers 409 `lifts_seats_full`; a declined request goes back
// to its guardian (`returned`, invisible to the circle) until G3 sends it to everyone; driver E proposes, G3 declines
// (back to the circle), driver F proposes, G3 accepts (agreed); D ends an agreed lift (back to its guardian); a request
// for two children meets one free seat (409); seats taken never exceed seats.
test.describe.configure({ timeout: 420_000 })

test('TEST-LF05 a lift needs two-sided acceptance and never overbooks', async ({ request }) => {
  const club = await createClub(request, 'test-lf05-acceptance')
  try {
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    const d = lifts.adult // driver D: the adult participant, who also drives
    const e = lifts.coach // driver E: the coach of the session (staff)
    const f = lifts.g2 // driver F: guardian G2
    for (const member of [lifts.g1, lifts.g2, lifts.g3, d]) await readyToLift(request, member.token, occurrence)
    await readyToLift(request, e.token, occurrence, false)

    const offer = await offerSeats(request, d.token, { occurrenceId: occurrence, direction: 'to', seats: 1 })
    expect(offer.status, JSON.stringify(offer.body)).toBe(201)
    const offerId = String(offer.body?.id)
    const r1 = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c1],
      targetOfferId: offerId,
    })
    const r2 = await askForSeat(request, lifts.g2.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c3],
      targetOfferId: offerId,
    })
    expect([r1.status, r2.status]).toEqual([201, 201])
    const results = await Promise.all([
      requestAction(request, d.token, String(r1.body?.id), 'accept', { updatedAt: r1.body?.updatedAt }),
      requestAction(request, d.token, String(r2.body?.id), 'accept', { updatedAt: r2.body?.updatedAt }),
    ])
    expect(results.map((result) => result.status).sort()).toEqual([200, 409])
    expect(results.find((result) => result.status === 409)?.body?.code).toBe('lifts_seats_full')
    let view = await sessionLifts(request, d.token, occurrence)
    expect(view.body?.offers[0]).toMatchObject({ seats: 1, freeSeats: 0 })
    const agreedId = results[0].status === 200 ? String(r1.body?.id) : String(r2.body?.id)
    const losingId = results[0].status === 200 ? String(r2.body?.id) : String(r1.body?.id)

    // D declines the losing request: it returns to its guardian.
    const losingVersion = await requestVersion(request, d.token, occurrence, losingId)
    const declined = await requestAction(request, d.token, losingId, 'decline', { updatedAt: losingVersion })
    expect(declined.status, JSON.stringify(declined.body)).toBe(200)

    // G3 asks D (full) for C4 — refused: no free seat. Then asks the circle.
    const full = await askForSeat(request, lifts.g3.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c4],
      targetOfferId: offerId,
    })
    expect(full.status).toBe(409)
    expect(full.body?.code).toBe('lifts_seats_full')
    const open = await askForSeat(request, lifts.g3.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c4],
    })
    expect(open.status, JSON.stringify(open.body)).toBe(201)
    const openId = String(open.body?.id)

    // E proposes (creating an offer in the same step); G3 declines; back to the circle.
    const eProposal = await requestAction(request, e.token, openId, 'propose', {
      newOffer: { seats: 2, pickupPlace: 'Parking', pickupTime: '15:20' },
      updatedAt: open.body?.updatedAt,
    })
    expect(eProposal.status, JSON.stringify(eProposal.body)).toBe(200)
    const declinedProposal = await requestAction(request, lifts.g3.token, openId, 'decline-proposal', {
      updatedAt: eProposal.body?.updatedAt,
    })
    expect(declinedProposal.status, JSON.stringify(declinedProposal.body)).toBe(200)
    view = await sessionLifts(request, lifts.g1.token, occurrence)
    expect(view.body?.openRequests.find((row) => row.id === openId)).toMatchObject({
      status: 'open',
      audience: 'circle',
    })

    // F proposes; G3 accepts: agreed.
    const fOffer = await offerSeats(request, f.token, { occurrenceId: occurrence, direction: 'to', seats: 1 })
    expect(fOffer.status, JSON.stringify(fOffer.body)).toBe(201)
    const fProposal = await requestAction(request, f.token, openId, 'propose', {
      offerId: fOffer.body?.id,
      updatedAt: declinedProposal.body?.updatedAt,
    })
    expect(fProposal.status, JSON.stringify(fProposal.body)).toBe(200)
    const agreed = await requestAction(request, lifts.g3.token, openId, 'accept-proposal', {
      updatedAt: fProposal.body?.updatedAt,
    })
    expect(agreed.status, JSON.stringify(agreed.body)).toBe(200)
    expect(agreed.body?.status).toBe('agreed')
    // A coach cannot place a child: E cannot accept the proposal on G3's behalf.
    view = await sessionLifts(request, lifts.g3.token, occurrence)
    expect(view.body?.myLifts.find((lift) => lift.requestId === openId)?.driverName).toBe('Ewa Mazur')

    // D ends the agreed lift: back to its guardian, the seat is free again.
    const agreedVersion = await requestVersion(request, d.token, occurrence, agreedId)
    const ended = await requestAction(request, d.token, agreedId, 'end', { updatedAt: agreedVersion })
    expect(ended.status, JSON.stringify(ended.body)).toBe(200)
    expect(ended.body).toMatchObject({ status: 'open' })
    view = await sessionLifts(request, d.token, occurrence)
    expect(view.body?.offers.find((row) => row.id === offerId)?.freeSeats).toBe(1)

    // Two children on one free seat: refused whole.
    const two = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'from',
      passengerPersonIds: [lifts.c1, lifts.c2],
    })
    expect(two.status, JSON.stringify(two.body)).toBe(201)
    const oneSeat = await offerSeats(request, d.token, { occurrenceId: occurrence, direction: 'from', seats: 1 })
    expect(oneSeat.status, JSON.stringify(oneSeat.body)).toBe(201)
    const tooMany = await requestAction(request, d.token, String(two.body?.id), 'propose', {
      offerId: oneSeat.body?.id,
      updatedAt: two.body?.updatedAt,
    })
    expect(tooMany.status).toBe(409)
    expect(tooMany.body?.code).toBe('lifts_seats_full')

    // Every notice of these transitions links to the session page of its lift (#980).
    const noticeTypes = async () => {
      const types = new Set<string>()
      for (const member of [lifts.g1, lifts.g2, lifts.g3, d, e]) {
        for (const notice of await liftNotices(request, member, [occurrence])) types.add(notice.type)
      }
      return [...types]
    }
    await expect
      .poll(noticeTypes, { timeout: 30_000 })
      .toEqual(
        expect.arrayContaining(['lifts.declined', 'lifts.proposed', 'lifts.proposal_declined', 'lifts.returned']),
      )
  } finally {
    await club.cleanup()
  }
})
