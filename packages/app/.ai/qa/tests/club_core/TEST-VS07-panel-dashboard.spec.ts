import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { prepareForAccessibilityScan, scanInColorSchemes, switchColorScheme } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { putSettings } from '../_fixtures/publication'
import { bodyFont, computed, contrast, htmlScope, resolvedColour, rgbOf } from '../_fixtures/style-refresh'
import { uiText } from '../_fixtures/ui-text'

// TEST-VS07 (new app style spec, phase 4, REQ-VS07, REQ-VS09; AC-VS07; #2165): the integration app runs
// `VEREINO_STYLE_REFRESH=all`. The administrator opens `/backend`, the sections list (`DataTable`) and a section's edit
// form (`CrudForm`) in light and dark, `pl` and `en`, at 1440 and 768 px:
// - `<html>` carries `vr` and `data-surface="panel"`; text is Roboto, headings Manrope; the page is #F2F4F7 in light and
//   the platform's dark page in dark;
// - the AppShell is unchanged: the sidebar and its links show (the same test ids), the greeting stays the one level-1
//   heading with its texts;
// - the greeting strip has the club colour with the computed foreground (white on #0b2a5b, black on #ffd400) at ≥ 4.5:1,
//   the date line in Manrope;
// - a widget card is `--card` with the 14 px card radius; no widget title, description or row link is clipped, among
//   them the long section name "Początkujący zaawansowani" in "Sections without a coordinator";
// - the list and the form read the scoped tokens (the table on `--card`, the field radius 10 px) with no markup change;
// - axe passes above the platform baseline on all three pages in both themes.
test.describe.configure({ timeout: 600_000 })

const NAVY = '#0b2a5b'
const YELLOW = '#ffd400'
const LONG_SECTION = 'Początkujący zaawansowani'
const LIGHT_PAGE = rgbOf('#f2f4f7')

async function setLocale(page: Page, locale: 'en' | 'pl'): Promise<void> {
  expect((await page.request.post('/api/auth/locale', { data: { locale } })).ok()).toBe(true)
}

/** The panel scope and its page values in the scheme the page shows. */
async function expectPanelScope(page: Page, scheme: 'light' | 'dark', label: string): Promise<void> {
  const scope = await htmlScope(page)
  expect(scope.classes, label).toContain('vr')
  expect(scope.surface, label).toBe('panel')
  const background = await resolvedColour(page, 'var(--background)')
  if (scheme === 'light') expect(background, label).toBe(LIGHT_PAGE)
  else expect(background, label).toBe(rgbOf('#0a0a0a'))
  expect((await bodyFont(page)).toLowerCase(), label).toContain('roboto')
}

/** The AppShell structure: the sidebar with its links (the same test ids as before the new look). */
async function expectShell(page: Page, label: string): Promise<void> {
  const sidebar = page.getByTestId('sidebar')
  await expect(sidebar, label).toBeVisible()
  await expect(sidebar.locator('a[href="/backend/club/sections"]'), label).toBeVisible()
}

/** Every element is fully shown: nothing cut off by `overflow: hidden` with `nowrap` (DD-VS10). */
async function expectNotClipped(elements: Locator, label: string): Promise<void> {
  const clipped = await elements.evaluateAll((nodes) =>
    nodes
      .filter((node) => node instanceof HTMLElement && node.offsetParent !== null)
      .filter((node) => (node as HTMLElement).scrollWidth > (node as HTMLElement).clientWidth + 1)
      .map((node) => node.textContent.trim()),
  )
  expect(clipped, label).toEqual([])
}

async function expectDashboard(page: Page, accent: string, foreground: string, label: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 }), label).toHaveText([
    uiText('vereino.dashboard.greeting', { exact: true, params: { name: 'Ada' } }),
  ])
  const strip = await computed(page.getByTestId('backend-greeting'))
  expect(strip.background, label).toBe(rgbOf(accent))
  expect(strip.text, label).toBe(rgbOf(foreground))
  expect(contrast(strip.background, strip.text), label).toBeGreaterThanOrEqual(4.5)
  const subtitle = await computed(page.getByTestId('backend-greeting-subtitle'))
  expect(subtitle.text, label).toBe(rgbOf(foreground))
  expect(subtitle.fontFamily.toLowerCase(), label).toContain('manrope')

  const dashboard = page.getByTestId('backend-dashboard')
  const sections = dashboard.getByTestId('sections-without-coordinator')
  await expect(sections.getByRole('link', { name: LONG_SECTION }), label).toBeVisible()
  const card = dashboard.locator('.grid > .group').filter({ has: page.getByTestId('sections-without-coordinator') })
  const cardStyle = await computed(card)
  expect(cardStyle.radius, label).toBe('14px')
  expect(cardStyle.background, label).toBe(await resolvedColour(page, 'var(--card)'))
  const title = card.locator(':scope > :first-child .font-medium').first()
  expect((await computed(title)).fontFamily.toLowerCase(), label).toContain('manrope')
  // Widget titles, descriptions and row links: none clipped.
  await expectNotClipped(dashboard.locator('.grid > .group > :first-child div, .grid > .group a'), label)
}

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
}

test('TEST-VS07 the new look in the panel: greeting in the club colour, widget cards, lists and forms, axe', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-vs07')
  try {
    // A section without a coordinator whose long name the dashboard lists (the owner's "Początkujący" review point).
    const sectionId = await createStructure(request, club.adminToken, 'sections', { name: LONG_SECTION })
    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    // `signInBrowser` sets a new password and ends the API tokens: a fresh token for the settings writes below.
    const adminToken = await getAuthToken(
      request,
      club.tenant.email,
      await signInBrowser(page, request, club, club.adminUserId, club.tenant.email),
    )

    for (const [accent, foreground] of [
      [NAVY, '#ffffff'],
      [YELLOW, '#000000'],
    ] as const) {
      expect((await putSettings(request, adminToken, { accentColor: accent })).status).toBe(200)
      for (const locale of ['pl', 'en'] as const) {
        await setLocale(page, locale)
        for (const width of [1440, 768]) {
          await page.setViewportSize({ width, height: 900 })
          await page.goto('/backend')
          await expect(page.getByTestId('backend-greeting-title')).toBeVisible()
          for (const scheme of ['light', 'dark'] as const) {
            await switchColorScheme(page, scheme)
            const label = `${accent} ${locale} ${String(width)} ${scheme}`
            await expectPanelScope(page, scheme, label)
            if (width === 1440) await expectShell(page, label)
            await expectDashboard(page, accent, foreground, label)
            if (locale === 'pl') await shot(page, testInfo, `b01-${accent.slice(1)}-${String(width)}-${scheme}`)
          }
          await switchColorScheme(page, 'light')
        }
      }
    }

    // A list (`DataTable`) and a form (`CrudForm`): scoped tokens and type, no markup change.
    for (const locale of ['pl', 'en'] as const) {
      await setLocale(page, locale)
      for (const width of [1440, 768]) {
        await page.setViewportSize({ width, height: 900 })
        await page.goto('/backend/club/sections')
        const table = page.getByRole('table').first()
        await expect(table.getByText(LONG_SECTION, { exact: true })).toBeVisible()
        await page.goto(`/backend/club/sections/${sectionId}/edit`)
        const nameInput = page.locator('[data-crud-field-id="name"] input').first()
        await expect(nameInput).toHaveValue(LONG_SECTION)
        for (const scheme of ['light', 'dark'] as const) {
          await switchColorScheme(page, scheme)
          const label = `form ${locale} ${String(width)} ${scheme}`
          await expectPanelScope(page, scheme, label)
          if (width === 1440) await expectShell(page, label)
          expect((await computed(page.getByTestId('section-edit-name'))).fontFamily.toLowerCase(), label).toContain(
            'manrope',
          )
          await expectNotClipped(page.getByTestId('section-edit-name'), label)
          if (locale === 'pl') await shot(page, testInfo, `section-form-${String(width)}-${scheme}`)
        }
        await switchColorScheme(page, 'light')
        await page.goto('/backend/club/sections')
        await expect(page.getByRole('table').first().getByText(LONG_SECTION, { exact: true })).toBeVisible()
        await expectPanelScope(page, 'light', `list ${locale} ${String(width)}`)
        if (locale === 'pl') await shot(page, testInfo, `sections-list-${String(width)}-light`)
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/backend/club/sections/${sectionId}/edit`)
    const fieldRadius = await page
      .locator('[data-crud-field-id="name"] input')
      .first()
      .evaluate((input) => {
        // The field's frame: the input or its platform wrapper, whichever draws the border.
        const frame = input.closest('[data-slot="input-wrapper"]') ?? input
        return getComputedStyle(frame).borderTopLeftRadius
      })
    expect(fieldRadius).toBe('10px')

    // axe above the platform baseline: the dashboard, the list and the form, both themes.
    const violations: Record<string, unknown> = {}
    for (const [path, ready] of [
      [
        '/backend',
        async () => {
          await expect(page.getByTestId('sections-without-coordinator')).toBeVisible()
        },
      ],
      [
        '/backend/club/sections',
        async () => {
          await expect(page.getByRole('table').first().getByText(LONG_SECTION)).toBeVisible()
        },
      ],
      [
        `/backend/club/sections/${sectionId}/edit`,
        async () => {
          await expect(page.locator('[data-crud-field-id="name"] input').first()).toBeVisible()
        },
      ],
    ] as const) {
      await page.goto(path)
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `${path} (new look)`, ready, { platformBaseline: true }),
      )
    }
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
