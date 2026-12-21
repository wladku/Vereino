import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import {
  askForSeat,
  liftsClubFor,
  myLifts,
  offerSeats,
  readyToLift,
  requestAction,
  sessionLifts,
  setPhone,
} from '../_fixtures/lifts'

// TEST-LF12 (parent lifts spec REQ-LF12, Q-LF07; #922): a teenager with an account, passenger of an agreed lift, sees
// the driver's name, the pickup place and time — no phone — in `/api/lifts/my` and in the session view; every write
// answers 403 `lifts_minor_read_only`.
test.describe.configure({ timeout: 420_000 })

test('TEST-LF12 a teenager sees their own lift and writes nothing', async ({ request }) => {
  const club = await createClub(request, 'test-lf12-teen')
  try {
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    await readyToLift(request, lifts.g1.token, occurrence)
    await readyToLift(request, lifts.g3.token, occurrence)
    await setPhone(request, lifts.g3.token, '+48 600 300 400')
    const offer = await offerSeats(request, lifts.g3.token, {
      occurrenceId: occurrence,
      direction: 'to',
      seats: 2,
      pickupPlace: 'Parking przy Biedronce',
      pickupTime: '15:10',
    })
    const ask = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.teen.personId],
      targetOfferId: offer.body?.id,
    })
    expect(ask.status, JSON.stringify(ask.body)).toBe(201)
    const accepted = await requestAction(request, lifts.g3.token, String(ask.body?.id), 'accept', {
      updatedAt: ask.body?.updatedAt,
    })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)

    const mine = await myLifts(request, lifts.teen.token)
    expect(mine.status, JSON.stringify(mine.body)).toBe(200)
    expect(mine.body?.items).toEqual([
      expect.objectContaining({
        driverName: 'Jan Nowak',
        pickupPlace: 'Parking przy Biedronce',
        pickupTime: '15:10',
        counterpartPhone: null,
      }),
    ])
    const view = await sessionLifts(request, lifts.teen.token, occurrence)
    expect(view.status, JSON.stringify(view.body)).toBe(200)
    expect(view.body?.role.minor).toBe(true)
    expect(view.body?.offers).toEqual([])
    // A bare '600' also matches random UUID hex (CI run 50765997224, PR #1833); match the phone's own shape.
    expect(JSON.stringify(view.body)).not.toMatch(/\+48|600 /)

    const write = await askForSeat(request, lifts.teen.token, {
      occurrenceId: occurrence,
      direction: 'from',
      passengerPersonIds: [lifts.teen.personId],
    })
    expect(write.status).toBe(403)
    expect(write.body?.code).toBe('lifts_minor_read_only')
    const offerWrite = await offerSeats(request, lifts.teen.token, {
      occurrenceId: occurrence,
      direction: 'to',
      seats: 1,
    })
    expect(offerWrite.status).toBe(403)
  } finally {
    await club.cleanup()
  }
})
