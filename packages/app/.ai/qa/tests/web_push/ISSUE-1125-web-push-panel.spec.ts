import { expect, test, type Page } from '@playwright/test'
import { getAuthToken, signInBrowserContext } from '../_fixtures/auth'
import { calendarDate, call } from '../_fixtures/club'
import {
  createCliClub,
  markCounted,
  operatorSession,
  pilotOf,
  pilotWrite,
  removeCliClub,
  runPilotDaily,
  signInWithNewPassword,
  type CliClub,
} from '../_fixtures/pilot-register'
import { uiText, uiTextIn } from '../_fixtures/ui-text'
import { newDevice, payloadsFor, setPreferences, startPushStub } from '../_fixtures/web-push'

// Web push spec phase 3 (#1125). TEST-WP08 (REQ-WP12, J-WP06, WP-AC-12): the club administrator opens the user menu ›
// "Push notifications" in the panel; `/backend/profile/push` shows its states at desktop and 375 px, in en and pl, in
// light and dark (no horizontal scroll, no console error); the administrator turns push on for this browser (the
// permission only after the switch), sends a test, and then the club's pilot reminder (`pilot_register.pilot_ending`,
// the daily job) arrives on that browser as a push with the generic reminder text, opening the club settings. A
// blocked permission shows its own explanation and no switch. When the next person (another club's administrator) signs
// in on the same browser, the panel's app-start confirm leaves the subscription with the administrator (#1166 review).
// Headless Chromium has no push service: an init script stands in for `PushManager` and the permission prompt.
test.describe.configure({ timeout: 600_000 })

const ID = 'backend-profile-push'

// The subscription and the permission live in `localStorage`, so they survive a navigation like a real browser's.
function mockPush() {
  return ({ endpoint, p256dh, auth }: { endpoint: string; p256dh: string; auth: string }) => {
    const counted = window as unknown as { __permissionAsks: number }
    counted.__permissionAsks = 0
    const STORE = '__mockPush'
    type Stored = { permission: NotificationPermission; key: number[] | null }
    let state: Stored = { permission: 'default', key: null }
    try {
      state = { ...state, ...(JSON.parse(window.localStorage.getItem(STORE) ?? '{}') as Partial<Stored>) }
    } catch {
      // No storage on this document (about:blank): start fresh.
    }
    const save = () => {
      try {
        window.localStorage.setItem(STORE, JSON.stringify(state))
      } catch {
        // As above.
      }
    }
    const subscription = (): PushSubscription | null =>
      state.key === null
        ? null
        : ({
            endpoint,
            options: { applicationServerKey: new Uint8Array(state.key).buffer },
            toJSON: () => ({ endpoint, keys: { p256dh, auth } }),
            unsubscribe: () => {
              state.key = null
              save()
              return Promise.resolve(true)
            },
          } as unknown as PushSubscription)
    Object.defineProperty(Notification, 'permission', { get: () => state.permission, configurable: true })
    Notification.requestPermission = () => {
      counted.__permissionAsks += 1
      state.permission = 'granted'
      save()
      return Promise.resolve(state.permission)
    }
    PushManager.prototype.getSubscription = function () {
      return Promise.resolve(subscription())
    }
    PushManager.prototype.subscribe = function (options?: PushSubscriptionOptionsInit) {
      const key = options?.applicationServerKey
      state.key = key instanceof Uint8Array ? Array.from(key) : []
      save()
      return Promise.resolve(subscription() as PushSubscription)
    }
  }
}

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

async function openPushPage(page: Page) {
  await page.goto('/backend/profile/push')
  const section = page.getByTestId(ID)
  await expect(section).toBeVisible({ timeout: 30_000 })
  await expect(section).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
  return section
}

test('ISSUE-1125-web-push-08 the administrator turns push on in the panel and gets the pilot reminder', async ({
  browser,
  request,
}, testInfo) => {
  const stub = await startPushStub()
  const { token: operator } = await operatorSession(request)
  let club: CliClub | null = null
  let otherClub: CliClub | null = null
  try {
    club = createCliClub('wp08')
    const admin = await signInWithNewPassword(request, club.adminUserId, club.email)
    // Quiet hours off so the pilot reminder never waits: the default window (21:00–07:00 club time) defers a
    // non-urgent push, and a CI run in the evening then saw no reminder at all (#1166, shard 8/9).
    await setPreferences(request, admin.token, { quietEnabled: false })
    const device = newDevice(stub, 'admin-browser')

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' && /web_push|push/i.test(message.text())) errors.push(message.text())
    })
    await context.addInitScript(mockPush(), {
      endpoint: device.endpoint,
      p256dh: device.p256dh,
      auth: device.auth.toString('base64url'),
    })
    await signInBrowserContext(page.request, club.email, admin.password)

    // The user menu item opens the page.
    await page.goto('/backend')
    await page.getByTestId('profile-dropdown-trigger').click()
    const item = page.getByTestId('profile-dropdown').getByRole('menuitem', { name: uiText('web_push.panel.menu') })
    await expect(item).toBeVisible()
    await item.click()
    await expect(page).toHaveURL(/\/backend\/profile\/push$/)

    // Every layout: the page, its switch and its categories, without horizontal scroll.
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
      for (const locale of ['pl', 'en'] as const) {
        await setLocale(page, locale)
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
          const section = await openPushPage(page)
          await expect(section.getByRole('heading', { level: 1 })).toHaveText(uiTextIn(locale, 'web_push.panel.title'))
          await expect(
            section.getByRole('switch', { name: uiTextIn(locale, 'web_push.panel.thisBrowser'), exact: true }),
          ).toBeVisible()
          await expect(
            section.getByRole('switch', { name: uiTextIn(locale, 'web_push.categories.reminders'), exact: true }),
          ).toBeVisible()
          await expect(section.getByTestId(`${ID}-no-devices`)).toBeVisible()
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
          await testInfo.attach(`wp08-${String(width)}-${locale}-${colorScheme}`, {
            body: await page.screenshot({ fullPage: true }),
            contentType: 'image/png',
          })
        }
      }
    }

    // On for this browser: the permission only after the switch, the browser listed, a test push delivered.
    await page.setViewportSize({ width: 1440, height: 900 })
    await setLocale(page, 'pl')
    const section = await openPushPage(page)
    expect(await page.evaluate(() => (window as unknown as { __permissionAsks: number }).__permissionAsks)).toBe(0)
    const toggle = section.getByRole('switch', { name: uiTextIn('pl', 'web_push.panel.thisBrowser'), exact: true })
    await toggle.focus()
    await page.keyboard.press('Space')
    await expect(section.getByTestId(`${ID}-devices`).getByRole('listitem')).toHaveCount(1, { timeout: 30_000 })
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(await page.evaluate(() => (window as unknown as { __permissionAsks: number }).__permissionAsks)).toBe(1)
    await section.getByTestId(`${ID}-test`).click()
    await expect(section.getByTestId(`${ID}-message`)).toHaveText(uiTextIn('pl', 'web_push.profile.testSent'))
    await expect.poll(() => payloadsFor(stub, device).length, { timeout: 30_000 }).toBe(1)

    // The pilot ends within 30 days: the daily job's reminder reaches this browser as a push.
    const counted = await markCounted(request, operator, await pilotOf(request, operator, club.slug))
    const started = await pilotWrite(request, operator, counted.id, '', {
      updatedAt: counted.updatedAt,
      startDate: calendarDate(0, 'Europe/Warsaw'),
      lengthMonths: 1,
      reason: 'pilot ending soon for the push test',
    })
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    expect(runPilotDaily(club)).toMatchObject({ status: 'ok', reminder: { done: true, days: 30 } })
    const reminders = () => payloadsFor(stub, device).filter((payload) => payload.category === 'reminders')
    await expect.poll(() => reminders().length, { timeout: 90_000 }).toBe(1)
    const pushed = reminders()[0]
    expect([uiTextIn('pl', 'web_push.push.reminder.title'), uiTextIn('en', 'web_push.push.reminder.title')]).toContain(
      pushed.title,
    )
    expect([uiTextIn('pl', 'web_push.push.reminder.body'), uiTextIn('en', 'web_push.push.reminder.body')]).toContain(
      pushed.body,
    )
    expect(pushed).toMatchObject({ url: '/backend/club/settings', urgent: false })
    expect(errors).toEqual([])

    // A shared office computer (#1166 review): the panel's sign-out removes no subscription, so the next person who
    // signs in here must not take this browser's subscription over or get one of their own without turning push on.
    otherClub = createCliClub('wp08b')
    const otherAdmin = await signInWithNewPassword(request, otherClub.adminUserId, otherClub.email)
    await page.request.post('/api/auth/logout')
    await signInBrowserContext(page.request, otherClub.email, otherAdmin.password)
    // The app-start confirm reads the config first on either path; any write it would make follows within moments.
    const checked = page.waitForResponse((response) => response.url().includes('/api/web_push/config'))
    await page.goto('/backend')
    await checked
    await page.waitForTimeout(3_000)
    const otherToken = await getAuthToken(request, otherClub.email, otherAdmin.password)
    const otherDevices = await call<{ total: number }>(request, 'GET', '/api/web_push/subscriptions', otherToken)
    expect(otherDevices.body?.total).toBe(0)
    const adminToken = await getAuthToken(request, club.email, admin.password)
    const adminDevices = await call<{ total: number }>(request, 'GET', '/api/web_push/subscriptions', adminToken)
    expect(adminDevices.body?.total).toBe(1)
    await context.close()

    // Notifications blocked in the browser: the explanation, no switch.
    const blockedContext = await browser.newContext({ viewport: { width: 375, height: 812 } })
    await blockedContext.addInitScript(() => {
      Object.defineProperty(Notification, 'permission', { get: () => 'denied', configurable: true })
    })
    const blocked = await blockedContext.newPage()
    await signInBrowserContext(blocked.request, club.email, admin.password)
    const denied = await openPushPage(blocked)
    await expect(denied.getByTestId(`${ID}-state-denied`)).toContainText(uiText('web_push.profile.state.denied'))
    await expect(denied.getByRole('switch', { name: uiText('web_push.panel.thisBrowser') })).toHaveCount(0)
    await blockedContext.close()
  } finally {
    await stub.close()
    if (club) await removeCliClub(request, club)
    if (otherClub) await removeCliClub(request, otherClub)
  }
})
