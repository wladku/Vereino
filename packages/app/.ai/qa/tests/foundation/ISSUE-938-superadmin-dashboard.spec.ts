import { expect, test, type Page, type Response } from '@playwright/test'
import { DEFAULT_CREDENTIALS } from '@open-mercato/core/helpers/integration/auth'
import { capturedCount, waitForCode } from '../_fixtures/auth'
import { uiTextIn } from '../_fixtures/ui-text'

// ISSUE-938 (clean-clone run of #578): the platform superadmin — every feature, but no person and no club grant —
// signs in on `/login` like a person (password, then the e-mailed code when challenged) and lands on `/backend`. The
// dashboard reads of "Departure requests", the payments widgets, "Requests awaiting approval" and the two menu counts
// still answer 403 (they need the `club_admin`/`treasurer` grant, which no feature check shows), but none raises the
// "Access denied" toast any more, and each widget shows its no-access state instead of "Could not load … Try again".
// Fails before the fix: the menu counts and the payments read raised the toast and the widgets showed their error box.
test.describe.configure({ timeout: 240_000 })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'

/** The reads that refuse a caller without the club grant; any other 4xx on `/backend` is a new problem. */
const GRANT_REFUSALS = [
  /^GET \/api\/people\/departure-requests\?\S* 403$/,
  /^GET \/api\/payments\/dashboard(\?only=counts)? 403$/,
  /^GET \/api\/facilities\/rentals\/requests\?\S* 403$/,
  // The superadmin is linked to no person: the member profile answers 404 and its banner says so.
  /^GET \/api\/people\/me 404$/,
]

/** Every same-origin HTTP 4xx the page receives while `run` loads it, as `METHOD path?query status`. */
async function refusalsWhile(page: Page, run: () => Promise<void>): Promise<string[]> {
  const origin = new URL(BASE_URL).origin
  const refusals: string[] = []
  const onResponse = (response: Response) => {
    const url = new URL(response.url())
    if (url.origin !== origin || response.status() < 400 || response.status() >= 500) return
    refusals.push(`${response.request().method()} ${url.pathname}${url.search} ${String(response.status())}`)
  }
  page.on('response', onResponse)
  try {
    await run()
    await page.waitForLoadState('networkidle')
  } finally {
    page.off('response', onResponse)
  }
  return refusals
}

/**
 * Every toast the page shows from now on, across navigations. A platform toast disappears after 3 seconds
 * (`FlashMessages`), so a locator checked after the reads settle can miss it; a MutationObserver reports each one.
 */
async function recordToasts(page: Page): Promise<string[]> {
  const toasts: string[] = []
  await page.exposeFunction('__issue938Toast', (text: string) => {
    toasts.push(text)
  })
  await page.addInitScript(() => {
    const report = (window as unknown as { __issue938Toast: (text: string) => void }).__issue938Toast
    const seen = new WeakSet<Element>()
    new MutationObserver(() => {
      for (const element of Array.from(document.querySelectorAll('.z-toast'))) {
        const text = (element as HTMLElement).innerText.trim()
        if (!text || seen.has(element)) continue
        seen.add(element)
        report(text)
      }
    }).observe(document, { childList: true, subtree: true, characterData: true })
  })
  return toasts
}

async function signInAsSuperadmin(page: Page) {
  const { email, password } = DEFAULT_CREDENTIALS.superadmin
  const since = capturedCount(email)
  await page.goto('/login')
  const form = page.locator('form[data-auth-ready="1"]')
  await expect(form).toBeVisible()
  await form.locator('input[name="email"]').fill(email)
  await form.locator('input[name="password"]').fill(password)
  await form.locator('input[name="password"]').press('Enter')
  await page.waitForURL((url) => url.pathname !== '/login', { timeout: 30_000 })
  if (new URL(page.url()).pathname === '/login/second-factor') {
    await page.getByTestId('second-factor-code').fill(await waitForCode(email, since))
    await page.keyboard.press('Enter')
  }
  await page.waitForURL((url) => url.pathname.startsWith('/backend'), { timeout: 30_000 })
}

test('ISSUE-938 the superadmin dashboard shows no-access states and no Access denied toast', async ({ page }) => {
  page.setDefaultTimeout(30_000)
  const toasts = await recordToasts(page)
  const landing = await refusalsWhile(page, () => signInAsSuperadmin(page))
  await expect(page.getByTestId('departure-requests-widget-forbidden')).toBeVisible()
  // `/login` asks the platform whether a session is already active; the 401 is its expected answer for a visitor
  // (sent with `x-om-unauthorized-redirect: 0`, so it never shows anything).
  const loginProbe = /^POST \/api\/auth\/feature-check 401$/
  expect(
    landing.filter((line) => !loginProbe.test(line) && !GRANT_REFUSALS.some((pattern) => pattern.test(line))),
    'unexpected 4xx while signing in and landing',
  ).toEqual([])
  expect(toasts, 'no toast while signing in and landing').toEqual([])

  for (const [locale, width] of [
    ['pl', 375],
    ['en', 1440],
  ] as const) {
    await page.setViewportSize({ width, height: 900 })
    await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
    const refusals = await refusalsWhile(page, async () => {
      await page.goto('/backend')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.getByTestId('departure-requests-widget-forbidden')).toContainText(
        uiTextIn(locale, 'people.dashboard.widgets.departureRequests.forbidden'),
      )
      await expect(page.getByTestId('facilities-widget-requests-forbidden')).toContainText(
        uiTextIn(locale, 'facilities.requests.errors.forbidden'),
      )
      const payments = page.locator('[data-testid^="payments-widget-"][data-testid$="-forbidden"]')
      await expect(payments.first()).toContainText(uiTextIn(locale, 'payments.dashboard.widgets.forbidden'))
    })
    const unexpected = refusals.filter((line) => !GRANT_REFUSALS.some((pattern) => pattern.test(line)))
    expect(unexpected, `unexpected 4xx on /backend (${locale})`).toEqual([])
    // The error boxes with "Try again" are gone; so is the toast.
    await expect(page.getByText(uiTextIn(locale, 'people.dashboard.widgets.departureRequests.error'))).toHaveCount(0)
    await expect(page.getByText(uiTextIn(locale, 'facilities.dashboard.requests.error'))).toHaveCount(0)
    // The menu counts read again on every navigation: wait past their reads before the last look.
    await page.waitForTimeout(1_000)
    expect(toasts, `no toast on /backend (${locale})`).toEqual([])
  }
})
