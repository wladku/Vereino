import { expect, test, type Browser, type Page } from '@playwright/test'
import { capturedCount, finishSignInOnPage } from '../_fixtures/auth'
import { createClub, uniqueSuffix, type Club } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { publish } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// TEST-GP04 (Google Play spec phase 1, REQ-GP11, DD-GP07, GP-AC-12; E40-S02 #1191): the web app knows it runs in the
// store app. The finder opened with the app's launch referrer (`android-app://org.vereino.app`) carries the flag to the
// club's origin with the one-time `vereino_twa=1` parameter, which is gone once the page has loaded; the club's sign-in
// page then shows "Another club?" (a link to the finder on the instance's address) and, signed in, the member menu
// offers no "Install" although the browser offers installation. Opened without the referrer, neither changes. A second
// app process runs with the club domain.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

const LAUNCH_REFERRER = 'android-app://org.vereino.app/'

let app: ClubDomainApp
let club: Club
let slug: string
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp()
  cleanups.push(() => app.stop())
  club = await createClub(request, 'gp04')
  cleanups.push(() => club.cleanup())
  slug = `qa-gp04-${uniqueSuffix()}`
  await publish(request, club.adminToken, slug, [])
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

/** A new browser whose member pages receive the browser's install offer before hydration (as in E31-S01). */
async function newPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } })
  await context.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      if (!location.pathname.startsWith('/club')) return
      const offer = new Event('beforeinstallprompt', { cancelable: true }) as Event & Record<string, unknown>
      offer.prompt = () => Promise.resolve()
      offer.userChoice = Promise.resolve({ outcome: 'dismissed' })
      window.dispatchEvent(offer)
    })
  })
  return context.newPage()
}

/** Finder → club A's sign-in page, opened with or without the store app's launch referrer. */
async function openClubFromFinder(page: Page, launchedByApp: boolean): Promise<string[]> {
  const seen: string[] = []
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) seen.push(frame.url())
  })
  if (launchedByApp) {
    // Chrome exposes the app's launch as `document.referrer = android-app://<package>/` on the first navigation;
    // Chromium drops a non-HTTP referrer passed to `goto`, so the launch navigation gets the same value here.
    await page.addInitScript(
      ({ referrer, finder }) => {
        if (location.href !== finder || sessionStorage.getItem('qa.launched') === '1') return
        sessionStorage.setItem('qa.launched', '1')
        Object.defineProperty(Document.prototype, 'referrer', { configurable: true, get: () => referrer })
      },
      { referrer: LAUNCH_REFERRER, finder: `${app.appUrl}/find-club` },
    )
  }
  await page.goto(`${app.appUrl}/find-club`)
  await page.getByTestId('club-finder-label').fill(slug)
  await page.getByTestId('club-finder-label').press('Enter')
  await page.waitForURL((url) => url.origin === app.clubUrl(slug) && url.pathname === '/login')
  await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
  return seen
}

async function signInAndOpenMore(page: Page): Promise<void> {
  const form = page.locator('form[data-auth-ready="1"]')
  await form.locator('input[name="email"]').fill(club.tenant.email)
  await form.locator('input[name="password"]').fill(club.tenant.password)
  const since = capturedCount(club.tenant.email)
  const answer = page.waitForResponse((response) => response.url().endsWith('/api/auth/login'))
  await form.locator('input[name="password"]').press('Enter')
  expect((await answer).ok()).toBe(true)
  await finishSignInOnPage(page, club.tenant.email, since)
  await page.goto(`${app.clubUrl(slug)}/club`)
  await expect(page.getByTestId('club-bottom-bar')).toBeVisible()
  await page.getByTestId('club-more').locator('summary').click()
}

test('TEST-GP04 inside the store app: the flag reaches the club, "Another club?" shows and Install hides', async ({
  browser,
}) => {
  const page = await newPage(browser)
  const seen = await openClubFromFinder(page, true)
  expect(seen.some((url) => url.startsWith(app.clubUrl(slug)) && url.includes('vereino_twa=1'))).toBe(true)
  await expect(page).not.toHaveURL(/vereino_twa/)
  expect(await page.evaluate(() => sessionStorage.getItem('vereino.twa'))).toBe('1')
  const other = page.getByTestId('twa-other-club')
  await expect(other).toHaveText(uiText('club_core.twa.otherClub'))
  await expect(other).toHaveAttribute('href', `${app.appUrl}/find-club`)

  await signInAndOpenMore(page)
  await expect(page.getByTestId('club-install')).toHaveCount(0)
  await page.context().close()
})

test('TEST-GP04 in a browser: no flag, no "Another club?", Install offered', async ({ browser }) => {
  const page = await newPage(browser)
  const seen = await openClubFromFinder(page, false)
  expect(seen.some((url) => url.includes('vereino_twa'))).toBe(false)
  expect(await page.evaluate(() => sessionStorage.getItem('vereino.twa'))).toBeNull()
  await expect(page.getByTestId('twa-other-club')).toHaveCount(0)

  await signInAndOpenMore(page)
  await expect(page.getByTestId('club-install')).toHaveText(uiText('club_core.webApp.install'))
  await page.context().close()
})
