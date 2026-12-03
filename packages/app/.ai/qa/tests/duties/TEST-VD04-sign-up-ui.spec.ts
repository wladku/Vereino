import { expect, test } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { dutiesClubFor, dutiesView } from '../_fixtures/duties'
import { uiText } from '../_fixtures/ui-text'

// TEST-VD04 in the browser (volunteer duty spec REQ-VD02, REQ-VD04, REQ-VD05, S-D1, M-D1; #1126): at 375 px the coach
// adds a duty slot in the staff "Dyżury" section; a guardian signs up with one tap (the who-sees-what text first), sees
// the confirmation in the live region and withdraws again; no duties read is refused on the session page; the member
// section is axe-clean and does not overflow in en and pl, light and dark.
test.describe.configure({ timeout: 600_000 })

test('TEST-VD04 the coach adds a slot and a guardian signs up with one tap in the browser', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-vd04-sign-up-ui')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence } = duties
    const refused: string[] = []
    page.on('response', (response) => {
      if (response.url().includes('/api/duties/') && response.status() >= 400) {
        refused.push(`${String(response.status())} ${response.url()}`)
      }
    })
    await page.setViewportSize({ width: 375, height: 812 })

    // S-D1: the coach adds a slot with the session's window.
    await signInBrowser(page, request, club, duties.coach.userId, duties.coach.email)
    await page.goto(`/club/occurrences/${occurrence}`)
    const staff = page.getByTestId('duties-staff')
    await expect(staff).toBeVisible()
    await expect(staff.getByTestId('duties-staff-empty')).toBeVisible()
    await staff.getByTestId('duties-add-slot').click()
    await page.getByTestId('duties-slot-name').fill('Bufet')
    await page.getByTestId('duties-slot-capacity').fill('2')
    await page.getByTestId('duties-slot-save').click()
    await expect(staff.getByTestId('duties-slot')).toHaveCount(1)
    await expect
      .poll(async () => (await dutiesView(request, duties.g1.token, occurrence)).body?.slots.map((row) => row.name))
      .toEqual(['Bufet'])

    // M-D1: the guardian signs up with one tap and withdraws.
    await switchBrowserUser(page, request, club, duties.g1.userId, duties.g1.email)
    await page.goto(`/club/occurrences/${occurrence}`)
    const section = page.getByTestId('duties-session')
    await expect(section).toBeVisible()
    const slot = section.getByTestId('duties-slot')
    await expect(slot).toHaveCount(1)
    await slot.getByTestId('duties-sign-up').click()
    await page.getByTestId('duties-sign-up-confirm').click()
    await expect(page.getByTestId('duties-live')).toHaveText(uiText('duties.club.signedUp', { exact: true }))
    await expect(slot.getByTestId('duties-withdraw')).toBeVisible()

    // en and pl, light and dark, 375 px: no overflow, axe-clean.
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto(`/club/occurrences/${occurrence}`)
      await expect(page.getByTestId('duties-session')).toBeVisible()
      await expectNoPageOverflow(page, 375)
      await prepareForAccessibilityScan(page)
      const violations = await scanInColorSchemes(page, testInfo, `session duties ${locale}`, async () => {
        await expect(page.getByTestId('duties-withdraw')).toBeVisible()
      })
      expect(violations).toEqual({})
    }

    await page.getByTestId('duties-withdraw').click()
    await page.getByTestId('duties-withdraw-confirm').click()
    await expect(page.getByTestId('duties-sign-up')).toBeVisible()
    // The browser sign-in ended G1's API token (lesson `sign-in-browser-ends-the-api-token`): read as the coordinator.
    expect((await dutiesView(request, duties.coordinator.token, occurrence)).body?.slots[0]?.free).toBe(2)
    expect(refused).toEqual([])
  } finally {
    await club.cleanup()
  }
})
