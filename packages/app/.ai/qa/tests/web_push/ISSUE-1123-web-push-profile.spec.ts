import { expect, test, type Browser, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { call, createClub, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'
import {
  newDevice,
  payloadsFor,
  pushClubFor,
  setPreferences,
  startPushStub,
  type PushClub,
} from '../_fixtures/web-push'

// TEST-WP06, profile part (web push spec REQ-WP01–REQ-WP04, WP-AC-01…WP-AC-04; #1123): the "Notifications" section of
// `/club/profile` at 375 px. Headless Chromium has no push service, so an init script stands in for `PushManager` and
// the permission prompt. A supported device: the permission only after the tap, the device in the list, a test push
// that arrives (decrypted) on the stub, a category switch saved, a stale save reported, the device removed. Unsupported
// browser, iPhone outside the installed app and a blocked permission each show their own explanation and no switch.
test.describe.configure({ timeout: 480_000 })

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'

function mockPush() {
  return ({ endpoint, p256dh, auth }: { endpoint: string; p256dh: string; auth: string }) => {
    const counted = window as unknown as { __permissionAsks: number }
    counted.__permissionAsks = 0
    let permission: NotificationPermission = 'default'
    Object.defineProperty(Notification, 'permission', { get: () => permission, configurable: true })
    Notification.requestPermission = () => {
      counted.__permissionAsks += 1
      permission = 'granted'
      return Promise.resolve(permission)
    }
    let current: unknown = null
    PushManager.prototype.getSubscription = function () {
      return Promise.resolve(current as PushSubscription | null)
    }
    PushManager.prototype.subscribe = function (options?: PushSubscriptionOptionsInit) {
      const key = options?.applicationServerKey
      current = {
        endpoint,
        options: { applicationServerKey: key instanceof Uint8Array ? key.buffer : key },
        toJSON: () => ({ endpoint, keys: { p256dh, auth } }),
        unsubscribe: () => {
          current = null
          return Promise.resolve(true)
        },
      }
      return Promise.resolve(current as PushSubscription)
    }
  }
}

async function profilePage(
  browser: Browser,
  club: Club,
  push: PushClub,
  options: Parameters<Browser['newContext']>[0] = {},
) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, ...options })
  const page = await context.newPage()
  const password = await signInBrowser(page, page.request, club, push.guardian.userId, push.guardian.email)
  return { page, password }
}

async function openProfile(page: Page) {
  await page.goto('/club/profile')
  const section = page.getByTestId('club-profile-push')
  await expect(section).toBeVisible({ timeout: 30_000 })
  await expect(section).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
  return section
}

test('ISSUE-1123-web-push-06 the profile section turns push on, saves preferences and explains each device state', async ({
  browser,
  request,
}) => {
  const club = await createClub(request, 'issue-1123-web-push-06')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    const device = newDevice(stub, 'browser')

    // A supported device.
    const { page, password } = await profilePage(browser, club, push)
    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' && /web_push|push/i.test(message.text())) errors.push(message.text())
    })
    await page.context().addInitScript(mockPush(), {
      endpoint: device.endpoint,
      p256dh: device.p256dh,
      auth: device.auth.toString('base64url'),
    })
    const section = await openProfile(page)
    expect(await page.evaluate(() => (window as unknown as { __permissionAsks: number }).__permissionAsks)).toBe(0)
    await expect(section.getByTestId('club-profile-push-no-devices')).toBeVisible()
    await section.getByRole('switch', { name: uiText('web_push.profile.thisDevice', { exact: true }) }).click()
    await expect(section.getByTestId('club-profile-push-devices').getByRole('listitem')).toHaveCount(1, {
      timeout: 30_000,
    })
    expect(await page.evaluate(() => (window as unknown as { __permissionAsks: number }).__permissionAsks)).toBe(1)
    await section.getByTestId('club-profile-push-test').click()
    await expect(section.getByTestId('club-profile-push-message')).toHaveText(uiText('web_push.profile.testSent'))
    await expect.poll(() => payloadsFor(stub, device).length, { timeout: 30_000 }).toBe(1)

    // A category off, saved for every device.
    const token = await getAuthToken(request, push.guardian.email, password)
    await section.getByRole('switch', { name: uiText('web_push.categories.session_changes', { exact: true }) }).click()
    await expect
      .poll(async () => {
        const prefs = await call<{ categories?: Record<string, boolean> }>(
          request,
          'GET',
          '/api/web_push/preferences',
          token,
        )
        return prefs.body?.categories?.session_changes
      })
      .toBe(false)

    // Saved elsewhere meanwhile: the stale save is reported and the current values are shown. The section first
    // finishes reloading after its own save; otherwise that reload may read the outside save and nothing is stale.
    await expect(section).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
    await setPreferences(request, token, { quietStart: '22:00' })
    await section.getByRole('switch', { name: uiText('web_push.profile.quietTitle', { exact: true }) }).click()
    await expect(section.getByTestId('club-profile-push-message')).toHaveText(uiText('web_push.profile.conflict'))
    await expect(section.locator('#club-profile-push-quiet-start')).toHaveValue('22:00')

    // Remove the device.
    await section.getByRole('button', { name: uiText('web_push.profile.removeDevice') }).click()
    await expect(section.getByTestId('club-profile-push-no-devices')).toBeVisible({ timeout: 30_000 })
    expect(errors).toEqual([])
    await page.context().close()

    // A browser without Web Push.
    const plain = await profilePage(browser, club, push)
    await plain.page.context().addInitScript(() => {
      delete (window as unknown as { PushManager?: unknown }).PushManager
    })
    const unsupported = await openProfile(plain.page)
    await expect(unsupported.getByTestId('club-profile-push-state-unsupported')).toHaveText(
      uiText('web_push.profile.state.unsupported'),
    )
    await expect(
      unsupported.getByRole('switch', { name: uiText('web_push.profile.thisDevice', { exact: true }) }),
    ).toHaveCount(0)
    await plain.page.context().close()

    // An iPhone in Safari, not the installed app.
    const iphone = await profilePage(browser, club, push, { userAgent: IPHONE_SAFARI, isMobile: true, hasTouch: true })
    const ios = await openProfile(iphone.page)
    await expect(ios.getByTestId('club-profile-push-state-ios_not_installed')).toHaveText(
      uiText('web_push.profile.state.iosNotInstalled'),
    )
    await iphone.page.context().close()

    // Notifications blocked in the browser.
    const blocked = await profilePage(browser, club, push)
    await blocked.page.context().addInitScript(() => {
      Object.defineProperty(Notification, 'permission', { get: () => 'denied', configurable: true })
    })
    const denied = await openProfile(blocked.page)
    await expect(denied.getByTestId('club-profile-push-state-denied')).toHaveText(
      uiText('web_push.profile.state.denied'),
    )
    // The same block inside the Android store app (the TWA flag of this tab, #1300) names the app's settings instead.
    await blocked.page.evaluate(() => {
      sessionStorage.setItem('vereino.twa', '1')
    })
    const deniedInApp = await openProfile(blocked.page)
    await expect(deniedInApp.getByTestId('club-profile-push-state-denied')).toHaveText(
      uiText('web_push.profile.state.deniedStoreApp'),
    )
    await blocked.page.context().close()
  } finally {
    await stub.close()
    await club.cleanup()
  }
})

// The app-start confirm runs on every `/club` page, also on the link pages that need no session (#1134 review). A
// device that still holds a push subscription after its session ended opens an invitation link: the silent confirm is
// refused (401) and the visitor stays on the link page instead of being sent to the session refresh and sign-in.
test('ISSUE-1123-web-push-07 the app-start push check leaves a signed-out visitor on a sessionless club link page', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } })
  try {
    await context.addInitScript(() => {
      Object.defineProperty(Notification, 'permission', { get: () => 'granted', configurable: true })
      const subscription = {
        endpoint: 'https://fcm.googleapis.com/fcm/send/issue-1134-signed-out',
        options: { applicationServerKey: new Uint8Array(65).buffer },
        toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/issue-1134-signed-out', keys: {} }),
        unsubscribe: () => Promise.resolve(true),
      }
      const registration = { pushManager: { getSubscription: () => Promise.resolve(subscription) } }
      ServiceWorkerContainer.prototype.getRegistration = () =>
        Promise.resolve(registration as unknown as ServiceWorkerRegistration)
    })
    const page = await context.newPage()
    const configRead = page.waitForResponse((response) => response.url().includes('/api/web_push/config'), {
      timeout: 30_000,
    })
    const linkPath = `/club/i/issue-1134-${Date.now().toString(36)}`
    await page.goto(linkPath)
    expect((await configRead).status()).toBe(401)
    // Give a redirect, if any, time to start before the URL is judged.
    await page.waitForLoadState('networkidle')
    expect(new URL(page.url()).pathname).toBe(linkPath)
  } finally {
    await context.close()
  }
})
