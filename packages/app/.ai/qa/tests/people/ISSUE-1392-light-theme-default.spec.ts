import { expect, test, type Page } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { createClub, uniqueSuffix } from '../_fixtures/club'
import { signInBrowser, signOutBrowser } from '../_fixtures/club-structure'
import { publish } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1392 (#1392): Vereino is light by default everywhere. A browser without a stored theme choice on a device in
// dark mode sees the public club page, the member area and the panel light, with no dark frame before hydration, and
// the profile's Appearance shows Light. A stored Dark or System still wins. The suite stores System for every other
// test (`playwright.config.ts`), so this one starts with empty storage.
test.describe.configure({ timeout: 300_000 })
test.use({ storageState: { cookies: [], origins: [] }, colorScheme: 'dark' })

const THEME_KEY = 'om-theme'

// Records whether the page's root ever carried the `dark` class, from the first byte on: an init script runs before
// the document's own scripts, so a dark frame between the first paint and hydration would show here.
async function watchForDarkFrames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const flags = window as unknown as { __sawDark?: boolean }
    flags.__sawDark = false
    const check = () => {
      // The root may not exist yet when the init script runs.
      const root = document.documentElement as HTMLElement | null
      if (root?.classList.contains('dark')) flags.__sawDark = true
    }
    new MutationObserver(check).observe(document, { attributes: true, attributeFilter: ['class'], subtree: true })
    check()
  })
}

async function expectTheme(page: Page, dark: boolean): Promise<void> {
  await page.waitForLoadState('networkidle')
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(dark)
  expect(await page.evaluate(() => (window as unknown as { __sawDark?: boolean }).__sawDark)).toBe(dark)
}

function stored(page: Page): Promise<string | null> {
  return page.evaluate((key) => localStorage.getItem(key), THEME_KEY)
}

async function openWithoutChoice(page: Page, path: string): Promise<void> {
  await page.goto(path)
  await page.evaluate((key) => {
    localStorage.removeItem(key)
  }, THEME_KEY)
  await page.reload()
}

test('ISSUE-1392 light by default on a dark device, a stored Dark or System choice still wins', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1392')
  try {
    const slug = `i1392-${uniqueSuffix()}`
    await publish(request, club.adminToken, slug, ['contact'])
    await watchForDarkFrames(page)
    await page.setViewportSize({ width: 375, height: 812 })

    // An anonymous visitor on a dark phone: the public club page is light, and Light becomes the stored choice.
    await page.goto(`/p/${slug}`)
    await expect(page.getByTestId('public-club-name')).toBeVisible()
    await expectTheme(page, false)
    expect(await stored(page)).toBe('light')

    // The visitor's own stored choice wins on the public page: Dark, then System on the dark phone.
    await page.evaluate((key) => {
      localStorage.setItem(key, 'dark')
    }, THEME_KEY)
    await page.reload()
    await expect(page.getByTestId('public-club-name')).toBeVisible()
    await expectTheme(page, true)
    await page.evaluate((key) => {
      localStorage.setItem(key, 'system')
    }, THEME_KEY)
    await page.reload()
    await expect(page.getByTestId('public-club-name')).toBeVisible()
    await expectTheme(page, true)

    // The sign-in page without a choice.
    await openWithoutChoice(page, '/login')
    await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
    await expectTheme(page, false)

    // The member area: light without a choice, Appearance shows Light and says Light is the default.
    const family = await familyFor(request, club)
    await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    await openWithoutChoice(page, '/club')
    await expectTheme(page, false)
    await page.goto('/club/profile')
    const section = page.getByTestId('club-profile-theme')
    await expect(section).toBeVisible()
    await expect(section.getByRole('radio', { name: uiText('common.theme.light', { exact: true }) })).toBeChecked()
    await expect(section).toContainText(uiText('people.club.profile.theme.description'))
    await expectTheme(page, false)

    // A member who picked Dark keeps it after a reload.
    await section.getByRole('radio', { name: uiText('common.theme.dark', { exact: true }) }).click()
    await expect.poll(() => stored(page)).toBe('dark')
    await page.reload()
    await expect(section.getByRole('radio', { name: uiText('common.theme.dark', { exact: true }) })).toBeChecked()
    await expectTheme(page, true)

    // The panel: light without a choice.
    await signOutBrowser(page)
    await page.setViewportSize({ width: 1280, height: 900 })
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    await openWithoutChoice(page, '/backend')
    await expectTheme(page, false)
    expect(await stored(page)).toBe('light')
  } finally {
    await club.cleanup()
  }
})
