import { expect, test, type Page, type Response } from '@playwright/test'
import {
  at,
  clubAtAddress,
  clubFamily,
  enterClubCodeOnPage,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  membershipsOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { addDays, cancelOccurrence, createActivity } from '../_fixtures/activities'
import { sessionsOf } from '../_fixtures/attendance'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { capturedCount } from '../_fixtures/auth'
import { calendarDate, testEmailFor } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { updateClubSettings } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'

// TEST-GA08 (guardian account spec J-GA02, J-GA04, REQ-GA02, REQ-GA04, AC-GA04; #1141): in the browser at 375 px, the
// guardian G linked between clubs A and B sees on A's Today the "Other clubs" tile with B's things to do, the switcher
// with a dot on B and "All clubs", and `/club/all` with both clubs' rows, each chip naming its club in text — in Polish
// and English, light and dark, without a blocking axe finding or a page overflow, and without a 403/404 call on Today
// (ISSUE-483). A row of B opens in B through the switch. A single-club guardian sees neither tile nor switcher, makes
// no refused call on Today, and is sent from `/club/all` back to Today. At 375 px no agenda title is cut: a cancelled
// session with a long name shows its whole title, struck through, with the "Cancelled" tag under it (#1312).
test.describe.configure({ mode: 'serial', timeout: 900_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'ga08a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'ga08b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

/** The 4xx answers of `origin` while `run` goes on (ISSUE-483's check). */
async function refusalsWhile(page: Page, origin: string, run: () => Promise<void>): Promise<string[]> {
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

async function signInAt(page: Page, origin: string, email: string, password: string) {
  await page.goto(`${origin}/login`)
  const form = page.locator('form[data-auth-ready="1"]')
  await expect(form).toBeVisible()
  await form.locator('input[name="email"]').fill(email)
  await form.locator('input[name="password"]').fill(password)
  await form.locator('input[name="password"]').press('Enter')
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))
}

/** The member pages follow the club's default locale, so it is set together with the cookie (as ISSUE-483 does). */
async function setClubLocale(page: Page, request: Parameters<typeof updateClubSettings>[0], locale: 'en' | 'pl') {
  const settings = await updateClubSettings(request, clubA.club.adminToken, { defaultLocale: locale })
  expect(settings.status, JSON.stringify(settings.body)).toBe(200)
  await page.context().addCookies([{ name: 'locale', value: locale, url: clubA.origin }])
}

test('TEST-GA08 All clubs, the tile and the switcher for a linked guardian only, both locales, light and dark, 375 px', async ({
  page,
  browser,
  request,
}, testInfo) => {
  // The config stores the System theme only on its own origin; store it on the club host too, or the dark scan
  // renders light (#1392, #1395).
  await prepareForAccessibilityScan(page)
  const email = testEmailFor('Anna')
  const guardian = await memberWithPassword(request, clubA, email, 'Anna')
  const invitation = await invitationFor(request, clubB, email, 'Anna')
  const gToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  expect((await linkThroughApi(request, clubA, clubB, invitation, gToken)).status).toBe(200)
  const rows = await membershipsOf([guardian.userId, invitation.userId])
  const rowB = rows.find((row) => row.user_id === invitation.userId)
  const wardA = await clubFamily(request, clubA, guardian.personId, {
    wardFirstName: 'Ola',
    groupName: 'Orliki',
    regulations: true,
  })
  const wardB = await clubFamily(request, clubB, invitation.personId, {
    wardFirstName: 'Kuba',
    groupName: 'Balet',
    regulations: true,
  })
  // A cancelled session of A with a long name: its title must stay whole at 375 px (#1312).
  const longTitle = 'Trening ogólnorozwojowy z koordynacją i bramkarzem'
  const training = await createActivity(request, clubA.club.adminToken, {
    groupId: wardA.groupId,
    name: longTitle,
    type: 'training',
    placeId: await createStructure(request, clubA.club.adminToken, 'places', { name: 'Hala GA08', kind: 'hall' }),
    startsOn: addDays(calendarDate(), 4),
    startTime: '17:00',
    endTime: '18:00',
  })
  const trainingSession = (await sessionsOf(request, clubA.club, training.id))[0]
  expect(trainingSession).toBeDefined()
  const cancelled = await cancelOccurrence(
    request,
    clubA.club.adminToken,
    trainingSession.id,
    'Hala zamknięta',
    trainingSession.updatedAt,
  )
  expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
  const single = await memberWithPassword(request, clubA, testEmailFor('Olek'), 'Olek')
  await clubFamily(request, clubA, single.personId, {
    wardFirstName: 'Iga',
    groupName: 'Orliki',
    regulations: true,
    groupId: wardA.groupId,
    announce: false,
  })
  const shortNames = (
    await at<{ clubs: { shortName: string }[] }>(request, 'GET', `${clubA.origin}/api/account_links/all/actions`, {
      token: gToken,
    })
  ).body?.clubs.map((club) => club.shortName)
  expect(shortNames).toHaveLength(2)

  await page.setViewportSize({ width: 375, height: 812 })
  await signInAt(page, clubA.origin, email, guardian.password)
  const violations: Record<string, unknown> = {}
  for (const locale of ['pl', 'en'] as const) {
    await setClubLocale(page, request, locale)

    // Today: the tile with B's things to do, the switcher with a dot on B; no refused call.
    const refusals = await refusalsWhile(page, clubA.origin, async () => {
      await page.goto(`${clubA.origin}/club`)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.getByTestId('club-today-other-clubs')).toBeVisible()
      await expect(page.getByTestId('club-today-other-clubs-pending')).not.toHaveAttribute('data-count', '0')
    })
    expect(refusals, `Today (${locale})`).toEqual([])
    await page.getByTestId('club-switcher').click()
    await expect(page.getByTestId(`club-switcher-dot-${String(rowB?.id)}`)).toBeVisible()
    await expect(page.getByTestId('club-switcher-all')).toHaveText(uiTextIn(locale, 'account_links.switcher.all'))
    await page.getByTestId('club-switcher-all').click()

    // All clubs: both clubs' rows, each chip names its club.
    await page.waitForURL((url) => url.origin === clubA.origin && url.pathname === '/club/all')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(uiTextIn(locale, 'account_links.all.title'))
    await expect(page.getByTestId('all-clubs-agenda-item')).toHaveCount(3)
    const chips = await page.getByTestId('all-clubs-agenda').getByTestId('all-clubs-chip').allTextContents()
    expect(new Set(chips)).toEqual(new Set(shortNames))
    await expect(
      page.getByTestId('all-clubs-todo-item').filter({ has: page.getByText(String(shortNames?.[1])) }),
    ).not.toHaveCount(0)
    // No title is cut (#1312); the cancelled one is whole, struck through, with its tag under it.
    for (const title of await page.getByTestId('all-clubs-agenda-title').all()) {
      const box = await title.evaluate((node) => ({ scroll: node.scrollWidth, client: node.clientWidth }))
      expect(box.scroll, (await title.textContent()) ?? '').toBeLessThanOrEqual(box.client)
    }
    const cancelledRow = page
      .getByTestId('all-clubs-agenda-item')
      .filter({ has: page.getByTestId('all-clubs-agenda-title').getByText(longTitle, { exact: true }) })
    await expect(cancelledRow.getByTestId('all-clubs-agenda-title')).toHaveCSS('text-decoration-line', 'line-through')
    await expect(cancelledRow).toContainText(uiTextIn(locale, 'account_links.all.agenda.cancelled'))
    await expectNoPageOverflow(page, 375)
    Object.assign(
      violations,
      await scanInColorSchemes(page, testInfo, `/club/all ${locale}`, async () => {
        await expect(page.getByTestId('all-clubs-todo-item').first()).toBeVisible()
      }),
    )
  }
  expect(violations).toEqual({})
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })

  // A session of B opens in B: the switch, "Continue", B's code (DD-GA06), then the session's page there.
  await page.goto(`${clubA.origin}/club/all`)
  await page
    .getByTestId('all-clubs-agenda-item')
    .and(page.locator(`[data-club="${String(rowB?.id)}"]`))
    .click()
  await page.waitForURL((url) => url.origin === clubB.origin && url.pathname.startsWith('/club/link/'))
  const since = capturedCount(email)
  await page.getByTestId('account-link-continue-button').click()
  await enterClubCodeOnPage(page, clubB.origin, email, since)
  await page.waitForURL((url) => url.origin === clubB.origin && url.pathname === `/club/occurrences/${wardB.sessionId}`)

  // A single-club guardian: no tile, no switcher, no refused call; `/club/all` sends them to Today.
  const other = await browser.newContext({ viewport: { width: 375, height: 812 } })
  try {
    const singlePage = await other.newPage()
    await signInAt(singlePage, clubA.origin, single.email, single.password)
    const refusals = await refusalsWhile(singlePage, clubA.origin, async () => {
      await singlePage.goto(`${clubA.origin}/club`)
      await expect(singlePage.getByTestId('club-tile-profile')).toBeVisible()
    })
    expect(refusals, 'Today of a single-club guardian').toEqual([])
    await expect(singlePage.getByTestId('club-today-other-clubs')).toHaveCount(0)
    await expect(singlePage.getByTestId('club-switcher')).toHaveCount(0)
    await singlePage.goto(`${clubA.origin}/club/all`)
    await singlePage.waitForURL((url) => url.origin === clubA.origin && url.pathname === '/club')
  } finally {
    await other.close()
  }
})
