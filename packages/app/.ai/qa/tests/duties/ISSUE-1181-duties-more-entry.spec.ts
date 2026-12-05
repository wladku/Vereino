import { expect, test, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { dutiesClubFor, setDuties } from '../_fixtures/duties'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1181 (follow-up of #1138; volunteer duty spec REQ-VD01): every member holds `duties.use`, so the member bar
// lists Duties behind More by the club's duties switch, which `GET /api/people/me` answers as `dutiesEnabled`. Switch
// off: `dutiesEnabled` is false and More has no Duties entry. Switch on: `dutiesEnabled` is true, More lists Duties and
// the entry opens `/club/duties`, where More is the current tab and still lists it.
test.describe.configure({ timeout: 600_000 })

const MORE = uiText('people.club.nav.more', { exact: true })
const ENTRY = uiText('people.club.nav.duties', { exact: true })

/** Opens More in the bottom bar. */
async function openMore(page: Page) {
  await page.getByTestId('club-bottom-bar').getByText(MORE).click()
  return page.getByTestId('club-more')
}

test('ISSUE-1181 More lists Duties only while the club has duties on', async ({ page, request }) => {
  const club = await createClub(request, 'issue-1181-duties-more')
  try {
    const { g1 } = await dutiesClubFor(request, club, { dutiesOn: false })
    const profile = async (token: string) =>
      (await call<{ dutiesEnabled?: boolean }>(request, 'GET', '/api/people/me', token)).body?.dutiesEnabled
    expect(await profile(g1.token)).toBe(false)

    await page.setViewportSize({ width: 375, height: 812 })
    // The browser sign-in ends the guardian's API tokens (lesson `sign-in-browser-ends-the-api-token`).
    const password = await signInBrowser(page, request, club, g1.userId, g1.email)
    const token = await getAuthToken(request, g1.email, password)
    await page.goto('/club')
    const offMore = await openMore(page)
    await expect(offMore.getByRole('link', { name: uiText('people.club.nav.profile', { exact: true }) })).toBeVisible()
    await expect(offMore.getByRole('link', { name: ENTRY })).toHaveCount(0)

    // The administrator's token is untouched by the guardian's browser sign-in.
    await setDuties(request, club.adminToken, { enabled: true })
    expect(await call(request, 'GET', '/api/duties/status', club.adminToken)).toMatchObject({
      status: 200,
      body: { enabled: true },
    })
    expect(await profile(token)).toBe(true)

    // A full page load reads the profile again.
    await page.goto('/club')
    const onMore = await openMore(page)
    const entry = onMore.getByRole('link', { name: ENTRY })
    await expect(entry).toHaveAttribute('href', '/club/duties')
    await entry.click()
    await expect(page).toHaveURL(/\/club\/duties$/)
    await expect(page.getByTestId('duties-mine')).toBeVisible()
    const pageMore = await openMore(page)
    await expect(pageMore.getByRole('link', { name: ENTRY })).toHaveAttribute('aria-current', 'page')
  } finally {
    await club.cleanup()
  }
})
