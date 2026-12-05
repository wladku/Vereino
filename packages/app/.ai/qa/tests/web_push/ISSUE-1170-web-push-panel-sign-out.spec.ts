import { expect, test } from '@playwright/test'
import { getAuthToken, signInBrowserContext } from '../_fixtures/auth'
import { call } from '../_fixtures/club'
import { createCliClub, removeCliClub, signInWithNewPassword, type CliClub } from '../_fixtures/pilot-register'
import { uiTextIn } from '../_fixtures/ui-text'
import { mockPush, newDevice, payloadsFor, startPushStub } from '../_fixtures/web-push'

// Panel sign-out removes this browser's push subscription (#1170, follow-up of the #1166 review; web push spec
// *Proposed Solution* 8, Q-WP02 item 3). The club administrator turns push on for this browser on
// `/backend/profile/push` and, on the same page load, signs out through the platform user menu's "Sign out": the push
// client catches that form, removes the subscription row and the browser subscription, and only then posts the logout.
// Afterwards the administrator has no device, a test push to the removed subscription is refused (404), nothing reaches
// the browser, and the sign-out itself still lands on the login page.
test.describe.configure({ timeout: 300_000 })

const ID = 'backend-profile-push'

test("ISSUE-1170-web-push-panel-sign-out the panel sign-out removes this browser's subscription", async ({
  browser,
  request,
}) => {
  const stub = await startPushStub()
  let club: CliClub | null = null
  try {
    club = createCliClub('wp1170')
    const admin = await signInWithNewPassword(request, club.adminUserId, club.email)
    const device = newDevice(stub, 'office-browser')

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await context.addInitScript(mockPush(), {
      endpoint: device.endpoint,
      p256dh: device.p256dh,
      auth: device.auth.toString('base64url'),
    })
    const page = await context.newPage()
    await signInBrowserContext(page.request, club.email, admin.password)
    await page.request.post('/api/auth/locale', { data: { locale: 'pl' } })

    // Push on for this browser.
    await page.goto('/backend/profile/push')
    const section = page.getByTestId(ID)
    await expect(section).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
    await section.getByRole('switch', { name: uiTextIn('pl', 'web_push.panel.thisBrowser'), exact: true }).click()
    await expect(section.getByTestId(`${ID}-devices`).getByRole('listitem')).toHaveCount(1, { timeout: 30_000 })
    const token = await getAuthToken(request, club.email, admin.password)
    const before = await call<{ items: Array<{ id: string }>; total: number }>(
      request,
      'GET',
      '/api/web_push/subscriptions',
      token,
    )
    expect(before.body?.total).toBe(1)
    const subscriptionId = before.body?.items[0]?.id ?? ''

    // Sign out through the platform user menu: the subscription goes first, then the logout posts.
    await page.getByTestId('profile-dropdown-trigger').click()
    const removed = page.waitForResponse(
      (response) => response.url().includes('/api/web_push/subscriptions') && response.request().method() === 'DELETE',
    )
    await page.getByTestId('profile-dropdown').locator('form[action="/api/auth/logout"] button[type="submit"]').click()
    expect((await removed).status()).toBe(204)
    await expect(page).toHaveURL(/\/login/, { timeout: 30_000 })
    const browserKey = await page.evaluate(() => {
      const stored = JSON.parse(window.localStorage.getItem('__mockPush') ?? '{}') as { key?: number[] | null }
      return stored.key ?? null
    })
    expect(browserKey).toBeNull()

    // The row is gone and no push reaches this browser.
    const freshToken = await getAuthToken(request, club.email, admin.password)
    const after = await call<{ total: number }>(request, 'GET', '/api/web_push/subscriptions', freshToken)
    expect(after.body?.total).toBe(0)
    const testPush = await call(request, 'POST', '/api/web_push/test', freshToken, { data: { subscriptionId } })
    expect(testPush.status).toBe(404)
    await page.waitForTimeout(2_000)
    expect(payloadsFor(stub, device)).toEqual([])
    await context.close()
  } finally {
    await stub.close()
    if (club) await removeCliClub(request, club)
  }
})
