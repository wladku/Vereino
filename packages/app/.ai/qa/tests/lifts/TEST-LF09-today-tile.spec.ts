import { expect, test } from '@playwright/test'
import { safeDay } from '../_fixtures/activities'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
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
import { updateClubSettings } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'

// TEST-LF09 (parent lifts spec REQ-LF09, M-P4; #922): with an agreed lift tomorrow and a decision waiting, the Today
// page shows the lifts tile with the next lift and "To decide: 1"; with lifts off the tile is gone. The tile is
// axe-clean at 375 px in en and pl (the club default locale), light and dark, without overflow or console errors (#1035).
test.describe.configure({ timeout: 480_000 })

test('TEST-LF09 the Today tile shows the next lift and the decisions waiting', async ({ page, request }, testInfo) => {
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
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    await signInBrowser(page, request, club, lifts.g1.userId, lifts.g1.email)
    const tile = page.getByTestId('club-today-lifts-tile')
    // #1035: M-P4 on the phone in en and pl, light and dark.
    for (const locale of ['en', 'pl'] as const) {
      // The member shell speaks the club's default locale (G1 has no preferred one).
      expect((await updateClubSettings(request, club.adminToken, { defaultLocale: locale })).status).toBe(200)
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto('/club')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(tile).toBeVisible()
      await expect(tile.getByRole('heading', { level: 2 })).toHaveText(uiTextIn(locale, 'lifts.today.title'))
      await expect(tile.getByTestId('club-today-lifts-next')).toContainText('Jan Nowak')
      await expect(tile.getByTestId('club-today-lifts-decisions')).toHaveAttribute('data-count', '1')
      await expectNoPageOverflow(page, 375)
      await prepareForAccessibilityScan(page)
      const violations = await scanInColorSchemes(page, testInfo, `today lifts tile ${locale}`, async () => {
        await expect(page.getByTestId('club-today-lifts-tile')).toBeVisible()
      })
      expect(violations).toEqual({})
    }
    expect(consoleErrors).toEqual([])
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
