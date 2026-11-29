import { expect, test } from '@playwright/test'
import { call, createClub } from '../_fixtures/club'
import {
  askForSeat,
  liftsClubFor,
  offerSeats,
  readyToLift,
  requestAction,
  requestVersion,
  sessionLifts,
} from '../_fixtures/lifts'

// TEST-LF03 (parent lifts spec REQ-LF03, LF-D03, LF-D09; #922): a consenting guardian D offers "both" with 3 seats (two
// offers); a second offer for `to` is refused (409 `lifts_offer_exists`); seats cannot go below the seats taken; a new
// pickup time flags the agreed lift until the guardian confirms; the coach K offers 2 seats `to` without the consent
// and withdraws it; D withdraws with a passenger, whose request goes back to the guardian (`open`, `returned`) and is
// not visible to the circle.
test.describe.configure({ timeout: 420_000 })

test('TEST-LF03 drivers offer, edit and withdraw seats', async ({ request }) => {
  const club = await createClub(request, 'test-lf03-offers')
  try {
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    const driver = lifts.g3
    await readyToLift(request, driver.token, occurrence)
    await readyToLift(request, lifts.g1.token, occurrence)
    await readyToLift(request, lifts.g2.token, occurrence)

    const both = await offerSeats(request, driver.token, { occurrenceId: occurrence, direction: 'both', seats: 3 })
    expect(both.status, JSON.stringify(both.body)).toBe(201)
    expect(both.body?.ids).toHaveLength(2)
    const duplicate = await offerSeats(request, driver.token, { occurrenceId: occurrence, direction: 'to', seats: 2 })
    expect(duplicate.status).toBe(409)
    expect(duplicate.body?.code).toBe('lifts_offer_exists')
    const tooMany = await offerSeats(request, lifts.g1.token, { occurrenceId: occurrence, direction: 'to', seats: 9 })
    expect(tooMany.status).toBe(400)

    let view = await sessionLifts(request, lifts.g1.token, occurrence)
    const toOffer = view.body?.offers.find((offer) => offer.direction === 'to')
    expect(view.body?.directions.to.freeSeats).toBe(3)
    expect(toOffer?.driverName).toBe('Jan Nowak')

    // G1 asks for both children; D accepts; seats taken 2 → seats 1 is refused.
    const asked = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c1, lifts.c2],
      targetOfferId: toOffer?.id,
    })
    expect(asked.status, JSON.stringify(asked.body)).toBe(201)
    const accepted = await requestAction(request, driver.token, String(asked.body?.id), 'accept', {
      updatedAt: asked.body?.updatedAt,
    })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    view = await sessionLifts(request, driver.token, occurrence)
    const mine = view.body?.offers.find((offer) => offer.direction === 'to')
    expect(mine?.freeSeats).toBe(1)
    const below = await call(request, 'PUT', `/api/lifts/offers/${String(mine?.id)}`, driver.token, {
      data: { seats: 1, updatedAt: mine?.updatedAt },
    })
    expect(below.status).toBe(409)
    expect((below.body as { code?: string }).code).toBe('lifts_seats_below_taken')

    // A new pickup time: the lift asks the guardian to confirm; the driver's side is confirmed.
    const moved = await call<{ updatedAt?: string }>(
      request,
      'PUT',
      `/api/lifts/offers/${String(mine?.id)}`,
      driver.token,
      {
        data: { pickupTime: '15:00', updatedAt: mine?.updatedAt },
      },
    )
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    const guardianView = await sessionLifts(request, lifts.g1.token, occurrence)
    const lift = guardianView.body?.myLifts[0]
    expect(lift).toMatchObject({ needsConfirmation: true, myConfirmationNeeded: true, pickupTime: '15:00' })
    const confirmed = await requestAction(request, lifts.g1.token, String(lift?.requestId), 'confirm', {
      updatedAt: lift?.updatedAt,
    })
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200)
    expect((await sessionLifts(request, lifts.g1.token, occurrence)).body?.myLifts[0]?.needsConfirmation).toBe(false)

    // The coach drives as staff, without the consent (LF-D03); then withdraws.
    await readyToLift(request, lifts.coach.token, occurrence, false)
    const coachOffer = await offerSeats(request, lifts.coach.token, {
      occurrenceId: occurrence,
      direction: 'to',
      seats: 2,
    })
    expect(coachOffer.status, JSON.stringify(coachOffer.body)).toBe(201)
    const withdrawn = await call(
      request,
      'POST',
      `/api/lifts/offers/${String(coachOffer.body?.id)}/withdraw`,
      lifts.coach.token,
      {
        data: { updatedAt: coachOffer.body?.updatedAt },
      },
    )
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200)

    // D withdraws the offer with G1's children on it: the request returns to G1, invisible to G2.
    view = await sessionLifts(request, driver.token, occurrence)
    const current = view.body?.offers.find((offer) => offer.direction === 'to')
    const gone = await call(request, 'POST', `/api/lifts/offers/${String(current?.id)}/withdraw`, driver.token, {
      data: { updatedAt: current?.updatedAt },
    })
    expect(gone.status, JSON.stringify(gone.body)).toBe(200)
    const g1View = await sessionLifts(request, lifts.g1.token, occurrence)
    expect(g1View.body?.myLifts).toHaveLength(0)
    expect(g1View.body?.decisions).toEqual([
      expect.objectContaining({ requestId: asked.body?.id, kind: 'choose_driver' }),
    ])
    const g2View = await sessionLifts(request, lifts.g2.token, occurrence)
    expect(g2View.body?.openRequests.some((row) => row.id === asked.body?.id)).toBe(false)
    // The guardian sends it to everyone: now the circle sees it.
    const version = await requestVersion(request, lifts.g1.token, occurrence, String(asked.body?.id))
    const sent = await requestAction(request, lifts.g1.token, String(asked.body?.id), 'send', {
      targetOfferId: null,
      updatedAt: version,
    })
    expect(sent.status, JSON.stringify(sent.body)).toBe(200)
    const g2After = await sessionLifts(request, lifts.g2.token, occurrence)
    // Both passenger rows share one `createdAt`, so their order follows the random ids: compare them sorted.
    const sentRow = g2After.body?.openRequests.find((row) => row.id === asked.body?.id)
    expect(sentRow?.audience).toBe('circle')
    expect([...(sentRow?.passengers ?? [])].sort()).toEqual(['Ida K.', 'Ola K.'])
  } finally {
    await club.cleanup()
  }
})
