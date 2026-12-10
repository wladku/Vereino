import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { familyFor } from '../_fixtures/attendance'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1375 (#1375; D-029, phone first): a member who holds only member features (no `dashboards.view`) and reaches
// the panel dashboard `/backend` — a bookmark, the signed-in `/`, an old link — lands on the member interface `/club`,
// never on the dashboard's "Dashboard unavailable" card. The API keeps its answer: the member's
// `GET /api/dashboards/layout` is still 403. The club administrator keeps the dashboard on `/backend`.
test.describe.configure({ timeout: 300_000 })

test('ISSUE-1375 a member who opens /backend lands on the member interface, staff keep the dashboard', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1375')
  try {
    const family = await familyFor(request, club)
    const { email, userId } = family.guardian
    const password = await signInBrowser(page, request, club, userId, email)

    // The API still refuses the dashboard layout to the member.
    const token = await getAuthToken(request, email, password)
    const layout = await call(request, 'GET', '/api/dashboards/layout', token)
    expect(layout.status, JSON.stringify(layout.body)).toBe(403)

    // The phone: `/backend` and the signed-in `/` both land in the member app, without the error card.
    await page.setViewportSize({ width: 375, height: 812 })
    for (const path of ['/backend', '/']) {
      await page.goto(path)
      await expect(page, path).toHaveURL(/\/club(\/[^?]*)?(\?.*)?$/)
      await expect(page.getByTestId('club-bottom-bar')).toBeVisible()
      await expect(page.getByTestId('backend-dashboard')).toHaveCount(0)
      await expect(page.getByText(uiText('dashboard.unavailable', { exact: true }))).toHaveCount(0)
    }

    // The club administrator keeps the dashboard.
    await page.setViewportSize({ width: 1280, height: 900 })
    await switchBrowserUser(page, request, club, club.adminUserId, club.tenant.email)
    await page.goto('/backend')
    await expect(page).toHaveURL(/\/backend$/)
    await expect(page.getByTestId('backend-dashboard')).toBeVisible()
    await expect(page.getByText(uiText('dashboard.unavailable', { exact: true }))).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
