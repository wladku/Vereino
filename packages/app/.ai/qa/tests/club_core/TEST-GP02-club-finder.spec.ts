import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub, uniqueSuffix, type Club } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { getWithHost } from '../_fixtures/host-request'
import { publish, putSettings } from '../_fixtures/publication'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// TEST-GP02 (Google Play spec phase 1, REQ-GP02, DD-GP02, GP-AC-02; E40-S02 #1191): the club finder on the instance's
// own address. The lookup answers the origin of a live club — published (A) or not (B) — and nothing else, 404 for an
// unknown label and on any other host, 400 for a label that cannot be a club address, and 429 on the 21st lookup within
// a minute. In the browser at 375 px, typing A's label opens A's sign-in page; `?next=` outside `/club/` and `/p/` is
// ignored, one inside is kept on A's origin; the last club is stored only after a successful lookup, and a tampered
// value is dropped (a foreign origin at once, a label that names no club after its lookup). Both locales, light and
// dark, no blocking axe violation, no console error. A second app process runs with the club domain and the test
// limiter (`OM_TEST_MODE`, opt-in per request).
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
const slugs = { a: '', b: '' }
const cleanups: Array<() => Promise<void>> = []

async function clubWithSlug(request: APIRequestContext, label: string): Promise<{ club: Club; slug: string }> {
  const club = await createClub(request, label)
  cleanups.push(() => club.cleanup())
  const slug = `qa-${label}-${uniqueSuffix()}`
  await publish(request, club.adminToken, slug, [])
  return { club, slug }
}

function finderUrl(label: string): string {
  return `${app.appUrl}/api/club_core/club-finder?label=${encodeURIComponent(label)}`
}

async function find(label: string, limited = false): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(finderUrl(label), { headers: limited ? { 'x-om-test-rate-limit': 'on' } : {} })
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

async function typeLabel(page: Page, label: string): Promise<void> {
  const field = page.getByTestId('club-finder-label')
  await field.fill(label)
  await field.press('Enter')
}

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ OM_TEST_MODE: '1', OM_TEST_AUTH_RATE_LIMIT_MODE: 'opt-in' })
  cleanups.push(() => app.stop())
  ;({ slug: slugs.a } = await clubWithSlug(request, 'gp02a'))
  const b = await clubWithSlug(request, 'gp02b')
  slugs.b = b.slug
  expect((await putSettings(request, b.club.adminToken, { publication: { enabled: false } })).status).toBe(200)
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

test('TEST-GP02 the lookup answers a live club’s origin only, on the instance host, within its limit', async () => {
  for (const slug of [slugs.a, slugs.b]) {
    const found = await find(`  ${slug.toUpperCase()} `)
    expect(found.status, slug).toBe(200)
    expect(found.body).toEqual({ origin: app.clubUrl(slug) })
  }
  const unknown = await find(`qa-unknown-${uniqueSuffix()}`)
  expect(unknown.status).toBe(404)
  expect(unknown.body.code).toBe('club_finder_not_found')
  for (const invalid of ['', 'Bad Label!', 'orlik.vereino.org', 'app', 'a'.repeat(64)]) {
    const refused = await find(invalid)
    expect(refused.status, invalid).toBe(400)
    expect(refused.body.code).toBe('club_finder_label_invalid')
  }

  // Off the instance host the lookup answers like an unknown label, also for a live club.
  for (const host of [`${slugs.a}.${app.domain}`, `${slugs.b}.${app.domain}`]) {
    const elsewhere = await getWithHost(app.port, host, `/api/club_core/club-finder?label=${slugs.a}`)
    expect(elsewhere.status, host).toBe(404)
    expect(elsewhere.body).not.toContain(app.clubUrl(slugs.a))
  }

  // 20 lookups a minute per client; the 21st answers 429 with `Retry-After`.
  for (let index = 0; index < 20; index += 1) {
    expect((await find(index % 2 === 0 ? slugs.a : `qa-none-${String(index)}`, true)).status).not.toBe(429)
  }
  const limited = await fetch(finderUrl(slugs.a), { headers: { 'x-om-test-rate-limit': 'on' } })
  expect(limited.status).toBe(429)
  expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0)
})

test('TEST-GP02 typing a club address opens its sign-in; next, last club and a tampered value', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const originA = app.clubUrl(slugs.a)

  // An off-site `next` is ignored: the person lands on A's sign-in page; the field shows the club domain.
  await page.goto(`${app.appUrl}/find-club?next=${encodeURIComponent('https://evil.example/club/x')}`)
  await expect(page.getByTestId('club-finder-domain')).toHaveText(`.${app.domain}`)
  await expect(page.getByTestId('club-finder-last')).toHaveCount(0)
  await expect(page.getByTestId('club-finder-label')).toBeFocused()

  // An unknown label: the not-found message, announced, and no last club stored.
  await typeLabel(page, `qa-unknown-${uniqueSuffix()}`)
  const problem = page.getByTestId('club-finder-problem')
  await expect(problem).toHaveText(uiText('club_core.finder.problem.not_found'))
  await expect(problem).toHaveAttribute('aria-live', 'polite')
  expect(await page.evaluate(() => localStorage.getItem('vereino.lastClubOrigin'))).toBeNull()

  // A malformed label is refused before any lookup.
  await typeLabel(page, 'Bad Label!')
  await expect(problem).toHaveAttribute('data-problem', 'invalid')

  await typeLabel(page, slugs.a)
  await page.waitForURL((url) => url.origin === originA && url.pathname === '/login')

  // Back on the finder: the last club is offered and reopens A (Today, or its sign-in without a session).
  await page.goto(`${app.appUrl}/find-club`)
  const last = page.getByTestId('club-finder-last')
  await expect(last).toContainText(`${slugs.a}.${app.domain}`)
  expect(await page.evaluate(() => localStorage.getItem('vereino.lastClubOrigin'))).toBe(originA)
  await last.click()
  await page.waitForURL((url) => url.origin === originA)

  // A `next` under /club/ is kept on A's origin.
  await page.goto(`${app.appUrl}/find-club?next=${encodeURIComponent('/club/profile/leave')}`)
  await typeLabel(page, slugs.a)
  await page.waitForURL((url) => url.origin === originA)
  expect(new URL(page.url()).origin).toBe(originA)

  // A tampered value naming a foreign origin is dropped at once.
  await page.goto(`${app.appUrl}/find-club`)
  await page.evaluate(() => {
    localStorage.setItem('vereino.lastClubOrigin', 'https://evil.example')
  })
  await page.reload()
  await expect(page.getByTestId('club-finder-label')).toBeVisible()
  await expect(page.getByTestId('club-finder-last')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('vereino.lastClubOrigin'))).toBeNull()

  // A well-formed value naming no club is looked up before use and then dropped.
  const ghost = `qa-ghost-${uniqueSuffix()}`
  await page.evaluate((origin) => {
    localStorage.setItem('vereino.lastClubOrigin', origin)
  }, app.clubUrl(ghost))
  await page.reload()
  await page.getByTestId('club-finder-last').click()
  await expect(problem).toHaveText(uiText('club_core.finder.problem.not_found'))
  await expect(page.getByTestId('club-finder-last')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('vereino.lastClubOrigin'))).toBeNull()
  expect(new URL(page.url()).origin).toBe(app.appUrl)

  // On a club's address the finder moves to the instance's address.
  await page.goto(`${originA}/find-club`)
  await page.waitForURL(`${app.appUrl}/find-club`)
})

test('TEST-GP02 the finder in both locales at 375 px, light and dark, without console errors', async ({
  page,
}, testInfo) => {
  // The config stores the System theme only on its own origin; store it on the club host too, or the dark scan
  // renders light (#1392, #1395).
  await prepareForAccessibilityScan(page)
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 375, height: 812 })
  for (const locale of ['en', 'pl'] as const) {
    const switched = await page.request.post(`${app.appUrl}/api/auth/locale`, { data: { locale } })
    expect(switched.ok()).toBe(true)
    await page.goto(`${app.appUrl}/find-club`)
    const finder = page.getByTestId('club-finder')
    await expect(finder.getByRole('heading', { level: 1 })).toHaveText(uiTextIn(locale, 'club_core.finder.title'))
    await expect(page.getByTestId('club-finder-submit')).toHaveText(uiTextIn(locale, 'club_core.finder.submit'))
    await expect(page.getByTestId('club-finder-privacy')).toHaveAttribute('href', '/privacy')
    await expect(page.getByTestId('club-finder-account-deletion')).toHaveAttribute('href', '/account-deletion')
    await expectNoPageOverflow(page, 375)
    const violations = await scanInColorSchemes(page, testInfo, `finder ${locale}`, async () => {
      await expect(finder).toBeVisible()
    })
    expect(violations).toEqual({})
  }
  expect(errors).toEqual([])
})
