import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { familyFor } from '../_fixtures/attendance'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { signInBrowser, signOutBrowser } from '../_fixtures/club-structure'
import { getMe, putMe } from '../_fixtures/members'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// ISSUE-1153 (#1153): a member picks the app's theme in `/club/profile` — System (the phone's setting), Light or
// Dark. The suite starts every browser with System stored (`playwright.config.ts`); the Light default of a browser
// without a stored choice is ISSUE-1392's. At 375 px: the choice applies at once, survives a reload and System
// follows the phone's setting again; the section passes axe in light and dark, in Polish and English, with 44 px choices. The choice is the
// platform's (`om-theme` in the browser), so the panel's theme switch in the profile menu shows the same state on the
// same device, both ways.
test.describe.configure({ timeout: 300_000 })

const THEME_KEY = 'om-theme'

function isDark(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.classList.contains('dark'))
}

async function expectDark(page: Page, dark: boolean): Promise<void> {
  await expect.poll(() => isDark(page)).toBe(dark)
}

function choice(page: Page, value: 'system' | 'light' | 'dark'): Locator {
  return page
    .getByTestId('club-profile-theme')
    .getByRole('radio', { name: uiText(`common.theme.${value}`, { exact: true }) })
}

async function openProfile(page: Page): Promise<void> {
  await page.goto('/club/profile')
  await expect(page.getByTestId('club-profile-theme')).toBeVisible()
}

test('ISSUE-1153 members choose System, Light or Dark in the profile and the panel switch stays in step', async ({
  page,
  request,
}, testInfo: TestInfo) => {
  const club = await createClub(request, 'issue-1153')
  try {
    const family = await familyFor(request, club)
    const { email, userId } = family.guardian
    const password = await signInBrowser(page, request, club, userId, email)

    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await openProfile(page)

    // System (the suite's stored choice) follows the phone's setting.
    await expect(choice(page, 'system')).toBeChecked()
    await expectDark(page, false)
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
    await expectDark(page, true)

    // Light while the phone is dark: applied at once, kept after a reload.
    await choice(page, 'light').click()
    await expect(choice(page, 'light')).toBeChecked()
    await expectDark(page, false)
    expect(await page.evaluate((key) => localStorage.getItem(key), THEME_KEY)).toBe('light')
    await page.reload()
    await expect(choice(page, 'light')).toBeChecked()
    await expectDark(page, false)

    // Dark while the phone is light, by keyboard (arrow to the choice, Space selects it): applied at once, kept after a reload.
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await choice(page, 'light').focus()
    await page.keyboard.press('ArrowDown')
    await expect(choice(page, 'dark')).toBeFocused()
    await page.keyboard.press('Space')
    await expect(choice(page, 'dark')).toBeChecked()
    await expectDark(page, true)
    await page.reload()
    await expect(choice(page, 'dark')).toBeChecked()
    await expectDark(page, true)

    // Back to System: the phone's setting rules again, also when it changes.
    await choice(page, 'system').click()
    await expect(choice(page, 'system')).toBeChecked()
    await expectDark(page, false)
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
    await expectDark(page, true)
    await page.reload()
    await expect(choice(page, 'system')).toBeChecked()
    await expectDark(page, true)

    // Phone first: each choice is a 44 px target and the page does not scroll sideways.
    for (const value of ['system', 'light', 'dark'] as const) {
      const box = await page.getByTestId(`club-profile-theme-${value}`).boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
    await expectNoPageOverflow(page)

    // axe, light and dark, in both languages (System lets the emulated scheme decide).
    const violations: Record<string, unknown> = {}
    for (const locale of ['pl', 'en'] as const) {
      const token = await getAuthToken(request, email, password)
      const me = await getMe(request, token)
      const saved = await putMe(request, token, { preferredLocale: locale }, me.body?.person.updatedAt)
      expect(saved.status, JSON.stringify(saved.body)).toBe(200)
      await page.setViewportSize({ width: 375, height: 812 })
      await openProfile(page)
      await expect(page.getByTestId('club-profile-theme').getByRole('heading', { level: 2 })).toHaveText(
        uiTextIn(locale, 'people.club.profile.theme.title'),
      )
      await expect(page.getByTestId('club-profile-theme-dark')).toHaveText(uiTextIn(locale, 'common.theme.dark'))
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `/club/profile theme (${locale})`, async () => {
          await expect(page.getByTestId('club-profile-theme')).toBeVisible()
        }),
      )
      // Evidence for the pull request: the section at 375 px in the scheme the scan ended with (dark).
      await testInfo.attach(`theme-section-${locale}-dark`, {
        body: await page.getByTestId('club-profile-theme').screenshot(),
        contentType: 'image/png',
      })
    }
    expect(violations).toEqual({})

    // The panel: the club administrator's profile-menu switch and the profile choice show one state on one device.
    await signOutBrowser(page)
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1280, height: 900 })
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    await openProfile(page)
    await choice(page, 'dark').click()
    await expectDark(page, true)
    await page.goto('/backend')
    await expectDark(page, true)
    await page.getByTestId('profile-dropdown-trigger').click()
    // Open Mercato 0.11.0 renders the theme toggle as a `menuitemcheckbox` (its switch is aria-hidden).
    const panelSwitch = page
      .getByTestId('profile-dropdown')
      .getByRole('menuitemcheckbox', { name: uiText('ui.profileMenu.theme', { exact: true }) })
    await expect(panelSwitch).toHaveAttribute('aria-checked', 'true')
    await panelSwitch.click()
    await expectDark(page, false)
    await openProfile(page)
    await expect(choice(page, 'light')).toBeChecked()
    await expectDark(page, false)
    await page.setViewportSize({ width: 375, height: 812 })
    await testInfo.attach('theme-section-light', {
      body: await page.getByTestId('club-profile-theme').screenshot(),
      contentType: 'image/png',
    })
  } finally {
    await club.cleanup()
  }
})
