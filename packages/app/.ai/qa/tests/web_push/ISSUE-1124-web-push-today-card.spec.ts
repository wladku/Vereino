import { expect, test, type Browser, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { call, createClub, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'
import { newDevice, pushClubFor, startPushStub, type PushClub } from '../_fixtures/web-push'

// TEST-WP06, Today card part (web push spec REQ-WP01, WP-AC-01, J-WP01; #1124): the installed app offers push once on
// Today. Headless Chromium is neither installed nor has a push service, so an init script makes
// `(display-mode: standalone)` match and stands in for `PushManager` and the permission prompt. In the browser (not
// installed) there is no card and no push read at all. In the installed app: the card at 375 px; "Not now" hides it,
// also after a reload and on another device of the account (the server copy); "Turn on" asks for the permission only
// after the tap, registers the device and the card is gone. Today answers no 403/404 (#483 rule) and logs no error.
test.describe.configure({ timeout: 480_000 })

type DeviceKeys = { endpoint: string; p256dh: string; auth: string }

/** The installed app with a push-capable browser whose permission was never asked. */
function installedWithPush() {
  return ({ endpoint, p256dh, auth }: DeviceKeys) => {
    const native = window.matchMedia.bind(window)
    window.matchMedia = (query: string) => {
      const result = native(query)
      if (!query.includes('display-mode: standalone')) return result
      Object.defineProperty(result, 'matches', { get: () => true, configurable: true })
      return result
    }
    const counted = window as unknown as { __permissionAsks: number }
    counted.__permissionAsks = 0
    // A browser remembers the answer across page loads; the init script runs again on each one.
    const KEY = '__vereinoTestPermission'
    let permission = (window.localStorage.getItem(KEY) ?? 'default') as NotificationPermission
    Object.defineProperty(Notification, 'permission', { get: () => permission, configurable: true })
    Notification.requestPermission = () => {
      counted.__permissionAsks += 1
      permission = 'granted'
      window.localStorage.setItem(KEY, permission)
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

type Watched = { page: Page; refusals: string[]; pushReads: string[]; errors: string[] }

async function todayPage(
  browser: Browser,
  club: Club,
  push: PushClub,
  keys: DeviceKeys | null,
): Promise<Watched & { password: string }> {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } })
  if (keys) await context.addInitScript(installedWithPush(), keys)
  const page = await context.newPage()
  const password = await signInBrowser(page, page.request, club, push.guardian.userId, push.guardian.email)
  const watched: Watched = { page, refusals: [], pushReads: [], errors: [] }
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (!url.pathname.startsWith('/api/')) return
    if (response.status() === 403 || response.status() === 404) {
      watched.refusals.push(`${String(response.status())} ${url.pathname}`)
    }
    if (url.pathname.startsWith('/api/web_push/')) watched.pushReads.push(url.pathname)
  })
  page.on('console', (message) => {
    if (message.type() === 'error' && /web_push|push/i.test(message.text())) watched.errors.push(message.text())
  })
  return { ...watched, password }
}

async function openToday(page: Page) {
  await page.goto('/club')
  await expect(page.getByTestId('club-today-tiles')).toBeVisible({ timeout: 30_000 })
  await page.waitForLoadState('networkidle')
}

test('ISSUE-1124-web-push-06 the installed app offers push once on Today', async ({ browser, request }, testInfo) => {
  const club = await createClub(request, 'issue-1124-web-push-06')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    const keysOf = (name: string): DeviceKeys => {
      const device = newDevice(stub, name)
      return { endpoint: device.endpoint, p256dh: device.p256dh, auth: device.auth.toString('base64url') }
    }

    // In the browser, not installed: no card and no push read.
    const plain = await todayPage(browser, club, push, null)
    await openToday(plain.page)
    await expect(plain.page.getByTestId('club-today-push-offer')).toHaveCount(0)
    expect(plain.pushReads).toEqual([])
    await plain.page.context().close()

    // The installed app: the card, first among the tiles; "Not now" hides it, also after a reload.
    const phone = await todayPage(browser, club, push, keysOf('phone'))
    await openToday(phone.page)
    const card = phone.page.getByTestId('club-today-push-offer')
    await expect(card).toBeVisible({ timeout: 30_000 })
    await expect(card).toContainText(uiText('web_push.today.body'))
    await expect(phone.page.getByTestId('club-today-tiles').locator(':scope > *').first()).toHaveAttribute(
      'data-testid',
      'club-today-push-offer',
    )
    // Evidence for the review: the card at 375 px in light and dark mode.
    await phone.page.screenshot({ path: testInfo.outputPath('today-card-375-light.png') })
    await phone.page.emulateMedia({ colorScheme: 'dark' })
    await phone.page.screenshot({ path: testInfo.outputPath('today-card-375-dark.png') })
    await phone.page.emulateMedia({ colorScheme: 'light' })
    const box = await card.boundingBox()
    expect(box?.width ?? 0).toBeLessThanOrEqual(375)
    expect(await phone.page.evaluate(() => (window as unknown as { __permissionAsks: number }).__permissionAsks)).toBe(
      0,
    )
    await card.getByRole('button', { name: uiText('web_push.today.later', { exact: true }) }).click()
    await expect(card).toHaveCount(0)
    const token = await getAuthToken(request, push.guardian.email, phone.password)
    await expect
      .poll(async () => {
        const prefs = await call<{ offerDismissedAt?: string | null }>(
          request,
          'GET',
          '/api/web_push/preferences',
          token,
        )
        return typeof prefs.body?.offerDismissedAt
      })
      .toBe('string')
    await openToday(phone.page)
    await expect(phone.page.getByTestId('club-today-push-offer')).toHaveCount(0)
    expect(phone.refusals).toEqual([])
    expect(phone.errors).toEqual([])
    await phone.page.context().close()

    // Another device of the account: the server copy of "Not now" hides it there too.
    const tablet = await todayPage(browser, club, push, keysOf('tablet'))
    await openToday(tablet.page)
    await expect(tablet.page.getByTestId('club-today-push-offer')).toHaveCount(0)
    await tablet.page.context().close()

    // After 30 days the card is back; "Turn on" asks for the permission after the tap and registers the device.
    const freshToken = await getAuthToken(request, push.guardian.email, tablet.password)
    const prefs = await call<{ updatedAt?: string | null }>(request, 'GET', '/api/web_push/preferences', freshToken)
    const reset = await call(request, 'PUT', '/api/web_push/preferences', freshToken, {
      data: { updatedAt: prefs.body?.updatedAt ?? null, offerDismissed: false },
    })
    expect(reset.status, JSON.stringify(reset.body)).toBe(200)
    const laptop = await todayPage(browser, club, push, keysOf('laptop'))
    await openToday(laptop.page)
    const offer = laptop.page.getByTestId('club-today-push-offer')
    await expect(offer).toBeVisible({ timeout: 30_000 })
    await offer.getByRole('button', { name: uiText('web_push.today.enable', { exact: true }) }).click()
    await expect(offer).toHaveCount(0, { timeout: 30_000 })
    expect(await laptop.page.evaluate(() => (window as unknown as { __permissionAsks: number }).__permissionAsks)).toBe(
      1,
    )
    const laptopToken = await getAuthToken(request, push.guardian.email, laptop.password)
    const devices = await call<{ items?: unknown[] }>(request, 'GET', '/api/web_push/subscriptions', laptopToken)
    expect(devices.body?.items ?? []).toHaveLength(1)
    // Push is on now: the card stays away.
    await openToday(laptop.page)
    await expect(laptop.page.getByTestId('club-today-push-offer')).toHaveCount(0)
    expect(laptop.refusals).toEqual([])
    expect(laptop.errors).toEqual([])
    await laptop.page.context().close()
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
