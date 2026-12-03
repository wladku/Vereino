import { expect, test } from '@playwright/test'
import { readNotifications } from '../_fixtures/activities'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { askForSeat, liftsClubFor, offerSeats, readyToLift, requestAction, sessionLifts } from '../_fixtures/lifts'
import { updateClubSettings } from '../_fixtures/members'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// TEST-LF02 (parent lifts spec REQ-LF02, M-P6; #922): on the phone, guardian G1 opens a session without the consent
// and gets the prompt linking to the profile; turns on "I take part in parent lifts" there; back on the session the
// section shows. With an agreed lift, withdrawing the consent (after a confirmation) ends the lift and the driver is
// notified. The profile's lifts consent switch is axe-clean at 375 px in en and pl (the club default locale), light and
// dark, without overflow or console errors (#1035).
test.describe.configure({ timeout: 600_000 })

test('TEST-LF02 a guardian joins lifts in the profile and leaves them', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'test-lf02-consent')
  try {
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    await page.setViewportSize({ width: 375, height: 812 })
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    // The browser sign-in ends G1's API tokens (lesson `sign-in-browser-ends-the-api-token`): take a fresh one.
    const password = await signInBrowser(page, request, club, lifts.g1.userId, lifts.g1.email)
    const g1Token = await getAuthToken(request, lifts.g1.email, password)
    await page.goto(`/club/occurrences/${occurrence}`)
    await expect(page.getByTestId('lifts-consent-prompt')).toBeVisible()
    await page.getByTestId('lifts-consent-prompt').getByRole('link').click()
    await expect(page).toHaveURL(/\/club\/profile/)
    const consent = page.getByTestId('club-profile-lifts')
    await expect(consent).toBeVisible()
    await consent.getByRole('switch').click()
    await page.getByRole('button', { name: uiText('people.club.profile.actions.save', { exact: true }) }).click()
    await expect.poll(async () => (await sessionLifts(request, g1Token, occurrence)).body?.consent.granted).toBe(true)

    // #1035: M-P6 on the phone in en and pl, light and dark.
    for (const locale of ['en', 'pl'] as const) {
      // The member shell speaks the club's default locale (G1 has no preferred one).
      expect((await updateClubSettings(request, club.adminToken, { defaultLocale: locale })).status).toBe(200)
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto('/club/profile')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      const section = page.getByTestId('club-profile-lifts')
      await expect(section.getByRole('heading', { level: 2 })).toHaveText(
        uiTextIn(locale, 'people.club.profile.lifts.title'),
      )
      await expect(section.getByRole('switch')).toBeChecked()
      await expectNoPageOverflow(page, 375)
      await prepareForAccessibilityScan(page)
      const violations = await scanInColorSchemes(page, testInfo, `profile lifts consent ${locale}`, async () => {
        await expect(page.getByTestId('club-profile-lifts').getByRole('switch')).toBeChecked()
      })
      expect(violations).toEqual({})
    }
    expect(consoleErrors).toEqual([])
    await page.goto(`/club/occurrences/${occurrence}`)
    await expect(page.getByTestId('lifts-offer-open')).toBeVisible()

    // The notice comes before the first write, in the UI.
    await page.getByTestId('lifts-request-open').click()
    await expect(page.getByTestId('lifts-notice')).toBeVisible()
    await page.getByTestId('lifts-notice-accept').click()
    await expect(page.getByTestId('lifts-request-sheet')).toBeVisible()
    await page.keyboard.press('Escape')

    // An agreed lift with G3 driving.
    await readyToLift(request, lifts.g3.token, occurrence)
    const offer = await offerSeats(request, lifts.g3.token, { occurrenceId: occurrence, direction: 'to', seats: 2 })
    const ask = await askForSeat(request, g1Token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c1],
      targetOfferId: offer.body?.id,
    })
    expect(ask.status, JSON.stringify(ask.body)).toBe(201)
    const accepted = await requestAction(request, lifts.g3.token, String(ask.body?.id), 'accept', {
      updatedAt: ask.body?.updatedAt,
    })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)

    // Withdrawing the consent asks first, then ends the lift; the driver is told.
    await page.goto('/club/profile')
    await page.getByTestId('club-profile-lifts').getByRole('switch').click()
    await page.getByRole('button', { name: uiText('people.club.profile.actions.save', { exact: true }) }).click()
    await page
      .getByRole('alertdialog')
      .or(page.getByRole('dialog'))
      .getByRole('button', { name: uiText('people.club.profile.consents.joinLifts.withdrawConfirm', { exact: true }) })
      .click()
    await expect
      .poll(async () => (await sessionLifts(request, lifts.g3.token, occurrence)).body?.myLifts.length, {
        timeout: 30_000,
      })
      .toBe(0)
    await expect
      .poll(
        async () =>
          (await readNotifications(request, lifts.g3.token)).filter((item) => item.type === 'lifts.ended').length,
        {
          timeout: 30_000,
        },
      )
      .toBe(1)
    const g1 = await sessionLifts(request, g1Token, occurrence)
    expect(g1.body?.consent.granted).toBe(false)
  } finally {
    await club.cleanup()
  }
})
