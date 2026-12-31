import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { addDays, createActivity } from '../_fixtures/activities'
import { familyFor, sessionsOf } from '../_fixtures/attendance'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanInColorSchemes,
  switchColorScheme,
} from '../_fixtures/axe'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser, signOutBrowser } from '../_fixtures/club-structure'
import { putSettings } from '../_fixtures/publication'
import { bodyFont, computed, contrast, htmlScope, resolvedColour, rgbOf } from '../_fixtures/style-refresh'

// TEST-VS03 (new app style spec, phase 1, REQ-VS01, REQ-VS02, REQ-VS09; AC-VS01, AC-VS02; #2162): the integration app runs
// `VEREINO_STYLE_REFRESH=all`. On `/login`, `/club` and `/club/calendar`, in light and dark, `pl` and `en`, at 375 px
// (no overflow at 320 px): `<html>` carries `vr` and `data-surface="member"`; the page and the text use the scoped values
// (#F2F4F7 page, #131A26 ink in light; the platform's dark page, never #F2F4F7, in dark); text is Roboto and headings
// Manrope. For a dark club colour (#0b2a5b) and a light one (#ffd400) the club header's text is the computed foreground
// (white, black) at ≥ 4.5:1 in both themes, and the line drawing shows. The focus outline of a bottom-bar tab and of a
// calendar range chip is the scoped `--foreground` read from `<html>`. A dialog (the coach's "Report absence") portalled
// into `<body>` shows the scoped `--card` and radius. axe passes in both themes.
test.describe.configure({ timeout: 600_000 })

const NAVY = '#0b2a5b'
const YELLOW = '#ffd400'
const LIGHT_PAGE = rgbOf('#f2f4f7')
const LIGHT_INK = rgbOf('#131a26')

async function setLocale(page: Page, locale: 'en' | 'pl'): Promise<void> {
  expect((await page.request.post('/api/auth/locale', { data: { locale } })).ok()).toBe(true)
}

/** The scope and the scoped page values of a member page in the scheme the page shows. */
async function expectMemberScope(page: Page, scheme: 'light' | 'dark'): Promise<void> {
  const scope = await htmlScope(page)
  expect(scope.classes).toContain('vr')
  expect(scope.surface).toBe('member')
  const background = await resolvedColour(page, 'var(--background)')
  if (scheme === 'light') {
    expect(background).toBe(LIGHT_PAGE)
    expect(await resolvedColour(page, 'var(--foreground)')).toBe(LIGHT_INK)
    expect(await resolvedColour(page, 'var(--card)')).toBe(rgbOf('#ffffff'))
  } else {
    expect(background).not.toBe(LIGHT_PAGE)
    expect(background).toBe(rgbOf('#0a0a0a'))
  }
  expect((await bodyFont(page)).toLowerCase()).toContain('roboto')
}

async function expectHeadingFont(page: Page): Promise<void> {
  const heading = page.locator('main h1').first()
  await expect(heading).toBeVisible()
  expect((await computed(heading)).fontFamily.toLowerCase()).toContain('manrope')
}

/** The club header: the computed foreground for the club colour, ≥ 4.5:1, and the line drawing visible. */
async function expectHeader(page: Page, accent: string, foreground: string, label: string): Promise<void> {
  const bar = page.getByTestId('club-header-bar')
  const colours = await computed(bar)
  expect(colours.background, label).toBe(rgbOf(accent))
  expect(colours.text, label).toBe(rgbOf(foreground))
  expect(contrast(colours.background, colours.text), label).toBeGreaterThanOrEqual(4.5)
  expect((await computed(page.getByTestId('club-name'))).text, label).toBe(rgbOf(foreground))
  await expect(bar.getByTestId('club-line-art')).toBeVisible()
  await expect(bar.getByTestId('club-shield')).toBeVisible()
}

/**
 * The focus indicator of a focused element is the scoped `--foreground`: the Vereino 2 px outline, or, on a platform
 * control (`shadow-focus`), the outer ring of its box shadow (`--focus-ring-outer` = `--foreground`).
 */
async function expectFocusIndicator(page: Page, target: Locator, label: string): Promise<void> {
  // Reached by the keyboard (back one stop and forward again), so `:focus-visible` applies as for a keyboard user.
  await target.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expect(target).toBeFocused()
  const foreground = await resolvedColour(page, 'var(--foreground)')
  const style = await computed(target)
  if (style.outlineStyle !== 'none' && style.outlineWidth !== '0px') {
    expect(style.outline, label).toBe(foreground)
    return
  }
  const expected = await target.evaluate((element) => {
    const probe = document.createElement('div')
    probe.style.boxShadow = '0 0 0 4px var(--foreground)'
    element.append(probe)
    const colour = getComputedStyle(probe).boxShadow.replace(/ 0px 0px 0px 4px$/, '')
    probe.remove()
    return colour
  })
  // A platform control animates its box shadow (`transition`), so the ring is read once the transition has settled.
  await expect
    .poll(() => target.evaluate((element) => getComputedStyle(element).boxShadow), { message: label })
    .toContain(expected)
}

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
}

test('TEST-VS03 the new look on member pages: scoped values, fonts, club header, focus, dialog, axe', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-vs03')
  try {
    const family = await familyFor(request, club)
    const today = calendarDate()
    // A one-off training in two days led by the coach, whose session page offers "Report absence".
    const { id: activityId } = await createActivity(request, club.adminToken, {
      groupId: family.zaki,
      name: 'Trening VS03',
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      startsOn: addDays(today, 2),
      startTime: '17:00',
      endTime: '18:30',
    })
    const session = (await sessionsOf(request, club, activityId)).at(0)
    if (!session) throw new Error('the one-off training has no session')
    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)

    // Sign-in page: member surface, scoped page, Roboto, no overflow.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/login')
    await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
    await expectMemberScope(page, 'light')
    await expectNoPageOverflow(page)
    await shot(page, testInfo, 'login-light')

    await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    for (const [accent, foreground] of [
      [NAVY, '#ffffff'],
      [YELLOW, '#000000'],
    ] as const) {
      expect((await putSettings(request, club.adminToken, { accentColor: accent })).status).toBe(200)
      for (const locale of ['pl', 'en'] as const) {
        await setLocale(page, locale)
        for (const path of ['/club', '/club/calendar']) {
          await page.setViewportSize({ width: 375, height: 812 })
          await page.goto(path)
          for (const scheme of ['light', 'dark'] as const) {
            await switchColorScheme(page, scheme)
            const label = `${accent} ${locale} ${path} ${scheme}`
            await expectMemberScope(page, scheme)
            await expectHeadingFont(page)
            await expectHeader(page, accent, foreground, label)
            await expectFocusIndicator(page, page.getByTestId('club-bottom-bar').getByRole('link').first(), label)
            if (path === '/club/calendar')
              await expectFocusIndicator(page, page.getByTestId('club-calendar-view-day'), label)
            if (locale === 'pl') await shot(page, testInfo, `${path.replaceAll('/', '_')}-${accent.slice(1)}-${scheme}`)
          }
          await switchColorScheme(page, 'light')
          await expectNoPageOverflow(page)
          await page.setViewportSize({ width: 320, height: 720 })
          await expectNoPageOverflow(page)
        }
      }
      // axe on both pages, both themes, for this club colour.
      for (const path of ['/club', '/club/calendar']) {
        await page.goto(path)
        const violations = await scanInColorSchemes(page, testInfo, `${path} ${accent}`, async () => {
          await expect(page.locator('main h1').first()).toBeVisible()
        })
        expect(violations).toEqual({})
      }
    }

    // A portalled dialog takes the scoped card and radius: the coach's "Report absence" on the session page.
    await signOutBrowser(page)
    family.coach.token = await getAuthToken(
      request,
      family.coach.email,
      await signInBrowser(page, request, club, family.coach.userId, family.coach.email),
    )
    await page.goto(`/club/occurrences/${session.id}?as=coach`)
    for (const scheme of ['light', 'dark'] as const) {
      await switchColorScheme(page, scheme)
      await page.getByTestId('club-session-report-absence').click()
      const dialog = page.getByTestId('club-absence-dialog')
      await expect(dialog).toBeVisible()
      const style = await computed(dialog)
      expect(style.background, scheme).toBe(await resolvedColour(page, 'var(--card)'))
      if (scheme === 'light') expect(style.background).toBe(rgbOf('#ffffff'))
      // `rounded-t-xl` = `--radius` (0.75rem in the scope) + 6px = 18px; the platform's is 16px.
      expect(style.radius, scheme).toBe('18px')
      await shot(page, testInfo, `absence-dialog-${scheme}`)
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    }
  } finally {
    await club.cleanup()
  }
})
