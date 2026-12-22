import { expect, test } from '@playwright/test'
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

async function legalFormOf(request: Parameters<typeof call>[0], token: string): Promise<string | null | undefined> {
  return (await call<Settings>(request, 'GET', '/api/club_core/settings', token)).body?.organiserLegalForm
}

test('ISSUE-1896 the organiser legal form: null by default, set through the API and the settings page, 400 unknown', async ({
  page,
  request,
}) => {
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
  } finally {
    await club.cleanup()
  }
})
