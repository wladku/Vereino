import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { updateClubSettings } from '../_fixtures/members'
import { uiText } from '../_fixtures/ui-text'

// Issue #1896: the optional legal form of the club's organiser. A new club reads null (not given); the club
// administrator sets it through `PUT /api/club_core/settings` and the settings page, an unknown form answers 400, and
// "Not given" clears it again. The export and restore of the value are checked in TEST-M07.
test.describe.configure({ timeout: 240_000 })

type Settings = { organiserLegalForm?: string | null; updatedAt?: string | null }

/** A screenshot of the club group of the settings form, kept in the test's output folder (browser evidence for the PR). */
async function shot(page: Page, testInfo: TestInfo, locale: 'en' | 'pl', width: number): Promise<void> {
  await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/backend/club/settings')
  const field = page.locator('[data-crud-field-id="organiserLegalForm"]')
  await expect(field).toContainText(uiText('club_core.settings.fields.organiserLegalForm'))
  await field.scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath(`legal-form-${locale}-${String(width)}.png`) })
}

async function legalFormOf(request: Parameters<typeof call>[0], token: string): Promise<string | null | undefined> {
  return (await call<Settings>(request, 'GET', '/api/club_core/settings', token)).body?.organiserLegalForm
}

test('ISSUE-1896 the organiser legal form: null by default, set through the API and the settings page, 400 unknown', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1896')
  try {
    let admin = club.adminToken
    expect(await legalFormOf(request, admin)).toBeNull()

    const saved = await updateClubSettings(request, admin, { organiserLegalForm: 'foundation' })
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect(await legalFormOf(request, admin)).toBe('foundation')

    const unknown = await updateClubSettings(request, admin, { organiserLegalForm: 'partnership' })
    expect(unknown.status, JSON.stringify(unknown.body)).toBe(400)
    expect(await legalFormOf(request, admin)).toBe('foundation')

    // The settings page shows the stored form, saves another one, and "Not given" clears it.
    page.setDefaultTimeout(30_000)
    // The browser sign-in resets the password and ends the earlier token (lesson `sign-in-browser-ends-the-api-token`).
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    admin = await getAuthToken(request, club.tenant.email, password)
    club.adminToken = admin
    await page.goto('/backend/club/settings')
    const select = page.locator('[data-crud-field-id="organiserLegalForm"] select')
    await expect(select).toHaveValue('foundation')
    await expect(select.locator('option')).toHaveCount(7)
    const save = page.getByRole('button', { name: uiText('club_core.settings.save', { exact: true }) }).first()

    await select.selectOption('sole_trader')
    await save.click()
    await expect.poll(() => legalFormOf(request, admin)).toBe('sole_trader')

    await page.reload()
    await expect(select).toHaveValue('sole_trader')
    await select.selectOption('none')
    await save.click()
    await expect.poll(() => legalFormOf(request, admin)).toBeNull()

    // Browser evidence: both locales, desktop and 375 px.
    await updateClubSettings(request, admin, { organiserLegalForm: 'association' })
    for (const [locale, width] of [
      ['en', 1280],
      ['pl', 1280],
      ['pl', 375],
      ['en', 375],
    ] as const) {
      await shot(page, testInfo, locale, width)
    }
  } finally {
    await club.cleanup()
  }
})
