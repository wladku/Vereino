import { expect, test } from '@playwright/test'
import { safeDay } from '../_fixtures/activities'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import {
  askForSeat,
  createMatch,
  liftsClubFor,
  myLifts,
  offerSeats,
  readyToLift,
  requestAction,
  setLifts,
} from '../_fixtures/lifts'

// TEST-LF09 (parent lifts spec REQ-LF09, M-P4; #922): with an agreed lift tomorrow and a decision waiting, the Today
// page shows the lifts tile with the next lift and "To decide: 1"; with lifts off the tile is gone.
test.describe.configure({ timeout: 480_000 })

test('TEST-LF09 the Today tile shows the next lift and the decisions waiting', async ({ page, request }) => {
  const club = await createClub(request, 'test-lf09-today')
  try {
    const lifts = await liftsClubFor(request, club, { day: calendarDate(1) })
    const { occurrence } = lifts
    const later = await createMatch(request, club, {
      groupId: lifts.zaki,
      placeId: lifts.place,
      coachPersonId: lifts.coach.personId,
      day: safeDay(undefined, 5),
      name: 'Mecz późniejszy',
    })
    await readyToLift(request, lifts.g1.token, occurrence)
    await readyToLift(request, lifts.g3.token, occurrence)
    // The next lift: G3 drives C1 to the first match.
    const offer = await offerSeats(request, lifts.g3.token, { occurrenceId: occurrence, direction: 'to', seats: 2 })
    const ask = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c1],
      targetOfferId: offer.body?.id,
    })
    const accepted = await requestAction(request, lifts.g3.token, String(ask.body?.id), 'accept', {
      updatedAt: ask.body?.updatedAt,
    })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    // A decision waiting for G1: G3 proposes a lift for C2 on the later match.
    const open = await askForSeat(request, lifts.g1.token, {
      occurrenceId: later.occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c2],
    })
    expect(open.status, JSON.stringify(open.body)).toBe(201)
    const proposed = await requestAction(request, lifts.g3.token, String(open.body?.id), 'propose', {
      newOffer: { seats: 3, pickupPlace: 'Parking', pickupTime: '15:00' },
      updatedAt: open.body?.updatedAt,
    })
    expect(proposed.status, JSON.stringify(proposed.body)).toBe(200)
    const summary = await myLifts(request, lifts.g1.token, true)
    expect(summary.body?.decisionsWaiting).toBe(1)
    expect(summary.body?.items).toHaveLength(1)

    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, lifts.g1.userId, lifts.g1.email)
    await page.goto('/club')
    const tile = page.getByTestId('club-today-lifts-tile')
    await expect(tile).toBeVisible()
    await expect(tile.getByTestId('club-today-lifts-next')).toContainText('Jan Nowak')
    await expect(tile.getByTestId('club-today-lifts-decisions')).toHaveAttribute('data-count', '1')
    await tile.getByTestId('club-today-lifts-next').click()
    await expect(page).toHaveURL(new RegExp(`/club/occurrences/${occurrence}`))

    await setLifts(request, club, false)
    await page.goto('/club')
    await expect(page.locator('main')).toBeVisible()
    await expect(page.getByTestId('club-today-lifts-tile')).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
