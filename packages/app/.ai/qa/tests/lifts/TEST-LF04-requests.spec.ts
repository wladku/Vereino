import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import { askForSeat, liftsClubFor, offerSeats, readyToLift, requestAction, sessionLifts } from '../_fixtures/lifts'

// TEST-LF04 (parent lifts spec REQ-LF04; #922): guardian G1 asks for both children to D's offer; a second request for
// C1 in the same direction is refused (409 `lifts_passenger_taken`); adult participant A asks for themselves to the
// circle and the circle sees it; a child who is not G1's ward on the roster answers 404; after G1 withdraws, C1 can be
// asked for again. The session view marks each ward busy in a direction with an active request (#976).
test.describe.configure({ timeout: 420_000 })

test('TEST-LF04 guardians and adult participants ask for seats', async ({ request }) => {
  const club = await createClub(request, 'test-lf04-requests')
  try {
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    for (const member of [lifts.g1, lifts.g3, lifts.adult, lifts.g2]) {
      await readyToLift(request, member.token, occurrence)
    }
    const offer = await offerSeats(request, lifts.g3.token, { occurrenceId: occurrence, direction: 'to', seats: 4 })
    expect(offer.status, JSON.stringify(offer.body)).toBe(201)

    const first = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c1, lifts.c2],
      targetOfferId: offer.body?.id,
      message: 'Ola ma fotelik',
    })
    expect(first.status, JSON.stringify(first.body)).toBe(201)
    const again = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c1],
    })
    expect(again.status).toBe(409)
    expect(again.body?.code).toBe('lifts_passenger_taken')
    // The other direction is free.
    const back = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'from',
      passengerPersonIds: [lifts.c1],
    })
    expect(back.status, JSON.stringify(back.body)).toBe(201)
    // #976: the session view marks each ward busy where they already have an active request, so the page hides
    // "Ask this driver" in a direction where no ward can still be asked for; the teenager T is still free both ways.
    const wards = new Map(
      ((await sessionLifts(request, lifts.g1.token, occurrence)).body?.myWardsOnRoster ?? []).map((ward) => [
        ward.personId,
        [...ward.busy].sort(),
      ]),
    )
    expect(wards.get(lifts.c1)).toEqual(['from', 'to'])
    expect(wards.get(lifts.c2)).toEqual(['to'])
    expect(wards.get(lifts.teen.personId)).toEqual([])

    const own = await askForSeat(request, lifts.adult.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.adult.personId],
    })
    expect(own.status, JSON.stringify(own.body)).toBe(201)
    const circle = await sessionLifts(request, lifts.g2.token, occurrence)
    expect(circle.body?.openRequests.find((row) => row.id === own.body?.id)).toMatchObject({
      requesterName: 'Adam Dorosły',
      passengers: ['Adam D.'],
      audience: 'circle',
    })
    // The addressed request is seen by its driver only, not by the rest of the circle.
    expect(circle.body?.openRequests.some((row) => row.id === first.body?.id)).toBe(false)
    const driverView = await sessionLifts(request, lifts.g3.token, occurrence)
    expect(driverView.body?.decisions).toEqual(
      expect.arrayContaining([expect.objectContaining({ requestId: first.body?.id, kind: 'answer_request' })]),
    )

    const foreign = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'from',
      passengerPersonIds: [lifts.c3],
    })
    expect(foreign.status).toBe(404)
    expect(foreign.body?.code).toBe('lifts_passenger_not_found')
    const otherGroup = await askForSeat(request, lifts.other.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.d1],
    })
    expect(otherGroup.status).toBe(404)

    const withdrawn = await requestAction(request, lifts.g1.token, String(first.body?.id), 'withdraw', {
      updatedAt: first.body?.updatedAt,
    })
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200)
    const askedAgain = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c1],
    })
    expect(askedAgain.status, JSON.stringify(askedAgain.body)).toBe(201)
  } finally {
    await club.cleanup()
  }
})
