import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub, uniqueSuffix } from '../_fixtures/club'
import { publicPitch } from '../_fixtures/public-places'
import { publish, putSectionPublic } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1450: the public pages' navigation is a row of chips — Club · Sections · Events · Facilities · Contact · Sign in.
// The current chip is filled and marked with `aria-current`; the row is one labelled `nav` landmark that scrolls sideways
// at 375 px (the page never does), brings the current chip into view on load and fits on one line on a desktop. Contact
// leads to the contact block of the club page (`#contact`), from the club page and from any other public page, and shows
// only while the club publishes its contact. Chips are at least 44 px high and reached by Tab in their order. Both
// locales; axe on P-01 in light and dark.
test.describe.configure({ timeout: 300_000 })

const PREFIX = 'club_core.public.nav'
const BLOCKS = ['places_calendar', 'online_requests', 'contact', 'events'] as const

async function setGuestLocale(page: Page, locale: 'en' | 'pl'): Promise<void> {
  expect((await page.request.post('/api/auth/locale', { data: { locale } })).ok()).toBe(true)
}

function chipRow(page: Page): Locator {
  return page.getByTestId('public-header').getByRole('navigation', { name: uiText(`${PREFIX}.label`, { exact: true }) })
}

/** The chips in order with their hrefs and labels, and which one is current and filled. */
async function expectChips(
  page: Page,
  slug: string,
  input: { contact: boolean; current: { id: string; kind: 'page' | 'location' } },
): Promise<void> {
  const row = chipRow(page)
  await expect(row).toHaveCount(1)
  const expected: Array<[string, string]> = [
    ['club', `/p/${slug}`],
    ['sections', `/p/${slug}#sections`],
    ['events', `/p/${slug}/events`],
    ['facilities', `/p/${slug}/places`],
    ...(input.contact ? [['contact', `/p/${slug}#contact`] as [string, string]] : []),
    ['signIn', `/login?club=${slug}`],
  ]
  await expect(row.getByRole('link')).toHaveCount(expected.length)
  const ids = await row.getByRole('link').evaluateAll((links) => links.map((link) => link.getAttribute('data-testid')))
  expect(ids).toEqual(expected.map(([id]) => `public-nav-${id}`))
  for (const [id, href] of expected) {
    const chip = row.getByTestId(`public-nav-${id}`)
    await expect(chip).toHaveAttribute('href', href)
    await expect(chip).toHaveText(uiText(`${PREFIX}.${id}`, { exact: true }))
    const height = (await chip.boundingBox())?.height ?? 0
    expect(height, `${id} height`).toBeGreaterThanOrEqual(44)
    if (id === input.current.id) await expect(chip).toHaveAttribute('aria-current', input.current.kind)
    else await expect(chip).not.toHaveAttribute('aria-current')
  }
  if (!input.contact) await expect(row.getByTestId('public-nav-contact')).toHaveCount(0)
  // Filled: the current chip's background differs from every other chip's.
  const backgrounds = await row
    .getByRole('link')
    .evaluateAll((links) =>
      links.map((link) => [link.hasAttribute('aria-current'), getComputedStyle(link).backgroundColor] as const),
    )
  const filled = backgrounds.filter(([current]) => current).map(([, color]) => color)
  const idle = new Set(backgrounds.filter(([current]) => !current).map(([, color]) => color))
  expect(filled).toHaveLength(1)
  expect(idle.has(filled[0]), 'the current chip is filled').toBe(false)
}

/** Whether the row scrolls, its scroll offset, and whether the current chip lies wholly inside the visible row. */
async function rowGeometry(page: Page) {
  return chipRow(page).evaluate((nav) => {
    const current = nav.querySelector('[aria-current]')
    const row = nav.getBoundingClientRect()
    const chip = current?.getBoundingClientRect()
    const tops = Array.from(nav.querySelectorAll('a')).map((link) => Math.round(link.getBoundingClientRect().top))
    return {
      scrolls: nav.scrollWidth > nav.clientWidth,
      scrollLeft: nav.scrollLeft,
      currentInView: chip ? chip.left >= row.left - 0.5 && chip.right <= row.right + 0.5 : null,
      oneLine: new Set(tops).size === 1,
    }
  })
}

test('ISSUE-1450 the public pages navigate with a scrollable chip row and a Contact chip', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1450')
  try {
    const slug = `i1450-${uniqueSuffix()}`
    const admin = club.adminToken
    const setup = await publicPitch(request, club, slug)
    await publish(request, admin, slug, BLOCKS, { contactPhone: '600 000 000' })
    expect(
      (await putSectionPublic(request, admin, setup.academy, { isPublic: true, publicSlug: 'akademia' })).status,
    ).toBe(200)

    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    const open = async (path: string, ready: string, width = 375) => {
      await page.setViewportSize({ width, height: width < 768 ? 812 : 1024 })
      await page.goto(path)
      await expect(page.getByTestId(ready).first()).toBeVisible()
    }

    for (const locale of ['en', 'pl'] as const) {
      await setGuestLocale(page, locale)

      // P-01 at 375 px: the chips, Club current; the row scrolls inside itself and the page does not.
      await open(`/p/${slug}`, 'public-sections')
      await expectChips(page, slug, { contact: true, current: { id: 'club', kind: 'page' } })
      const clubRow = await rowGeometry(page)
      expect(clubRow.scrolls, `${locale}: the chip row scrolls at 375 px`).toBe(true)
      expect(clubRow.currentInView).toBe(true)
      await expectNoPageOverflow(page, 375)

      // Tab walks the chips in their order.
      const row = chipRow(page)
      await row.getByTestId('public-nav-club').focus()
      for (const id of ['sections', 'events', 'facilities', 'contact', 'signIn']) {
        await page.keyboard.press('Tab')
        await expect(row.getByTestId(`public-nav-${id}`)).toBeFocused()
      }

      // Contact jumps to the contact block of the club page.
      await page.goto(`/p/${slug}`)
      await expect(page.getByTestId('public-sections').first()).toBeVisible()
      await chipRow(page).getByTestId('public-nav-contact').click()
      await expect(page).toHaveURL(new RegExp(`/p/${slug}#contact$`))
      await expect(page.locator('#contact')).toBeInViewport()

      // A section page: Sections marks its location.
      await open(`/p/${slug}/sections/akademia`, 'public-breadcrumb-club')
      await expectChips(page, slug, { contact: true, current: { id: 'sections', kind: 'location' } })
      await expectNoPageOverflow(page, 375)

      // The facilities list: the current chip lies beyond the first screen and is scrolled into view on load.
      await open(`/p/${slug}/places`, 'public-footer')
      await expectChips(page, slug, { contact: true, current: { id: 'facilities', kind: 'page' } })
      const placesRow = await rowGeometry(page)
      expect(placesRow.currentInView, `${locale}: Facilities scrolled into view`).toBe(true)
      expect(placesRow.scrollLeft, `${locale}: the row scrolled`).toBeGreaterThan(0)
      await expectNoPageOverflow(page, 375)

      // From another page, Contact opens the club page at its contact block.
      await chipRow(page).getByTestId('public-nav-contact').click()
      await expect(page).toHaveURL(new RegExp(`/p/${slug}#contact$`))
      await expect(page.locator('#contact')).toBeInViewport()

      // Desktop: one line, no scrolling.
      await open(`/p/${slug}/events`, 'public-footer', 1280)
      await expectChips(page, slug, { contact: true, current: { id: 'events', kind: 'page' } })
      const desktop = await rowGeometry(page)
      expect(desktop.scrolls, `${locale}: the chip row scrolls on a desktop`).toBe(false)
      expect(desktop.oneLine, `${locale}: one line on a desktop`).toBe(true)

      // Accessibility of P-01 with the chip row, light and dark.
      await open(`/p/${slug}`, 'public-sections')
      const violations = await scanInColorSchemes(page, testInfo, `club page ${locale}`, async () => {
        await expect(page.getByTestId('public-sections').first()).toBeVisible()
      })
      expect(violations).toEqual({})
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
      await page.getByTestId('public-header').screenshot({ path: testInfo.outputPath(`chips-${locale}-375.png`) })
    }

    // Negative case: without a published contact there is no Contact chip.
    await publish(request, admin, slug, ['places_calendar', 'online_requests', 'events'])
    await setGuestLocale(page, 'en')
    await open(`/p/${slug}`, 'public-sections')
    await expectChips(page, slug, { contact: false, current: { id: 'club', kind: 'page' } })
    await expect(page.locator('#contact')).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
