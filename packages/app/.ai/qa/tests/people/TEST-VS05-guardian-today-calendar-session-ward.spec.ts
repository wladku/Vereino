import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { addDays, weekdayOf } from '../_fixtures/activities'
import { declare, familyFor, oneOff } from '../_fixtures/attendance'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanInColorSchemes,
  switchColorScheme,
} from '../_fixtures/axe'
import { calendarDate, createClub, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { updateClubSettings } from '../_fixtures/members'
import { putSettings } from '../_fixtures/publication'
import { computed, resolvedColour, rgbOf } from '../_fixtures/style-refresh'
import { uiTextIn } from '../_fixtures/ui-text'

// TEST-VS05, guardian part B (new app style spec, phase 2, REQ-VS03, REQ-VS04, REQ-VS05, REQ-VS09; AC-VS03, AC-VS04,
// AC-VS05; #2163): the integration app runs `VEREINO_STYLE_REFRESH=all`. A guardian of two wards in Żaki, with a match
// and a training tomorrow, opens Today, the calendar, the match page and a ward page, in `pl` and `en`, light and dark,
// at 375 px with no overflow at 320 px:
// - Today: the greeting band and the first session (the hero) in the club colour with its computed foreground, for a
//   dark and a light club colour; each ward's marker on the session row and the waiting row; the wards' unanswered match
//   is a yellow decision card; at most three tiles;
// - the calendar keeps its four views (no month grid, no child filter, LQ-10), each guardian entry carries both markers
//   with the names; the empty day is a card, the loading and error states show;
// - the match page: each ward's waiting answer is the yellow decision card, the guardian sees no attendance counts
//   (LQ-11), and after "Attending" the card is white with a success band;
// - the ward page carries the ward's marker, the same one as on the other pages;
// - the two markers differ, are never yellow, green or red, and nothing but a waiting decision or a warning tag is yellow.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const NAVY = '#0b2a5b'
const YELLOW = '#ffd400'

/** The member pages follow the club's default locale, so it is set together with the cookie (as ISSUE-493). */
async function switchLocale(page: Page, request: APIRequestContext, club: Club, locale: 'en' | 'pl') {
  const settings = await updateClubSettings(request, club.adminToken, { defaultLocale: locale })
  expect(settings.status, JSON.stringify(settings.body)).toBe(200)
  await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
}

/** The hue (0–360) and saturation (0–1) of `rgb(r, g, b)`. */
function hueOf(rgb: string): { hue: number; saturation: number } {
  const [r, g, b] = (rgb.match(/\d+/g) ?? []).slice(0, 3).map((value) => Number(value) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  const lightness = (max + min) / 2
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1))
  let hue = 0
  if (delta !== 0) {
    if (max === r) hue = 60 * (((g - b) / delta) % 6)
    else if (max === g) hue = 60 * ((b - r) / delta + 2)
    else hue = 60 * ((r - g) / delta + 4)
  }
  return { hue: (hue + 360) % 360, saturation }
}

/** The markers in `scope`: one per ward, distinct slots and colours, never yellow, green or red, each with the name. */
async function expectWardMarkers(scope: Locator, names: string[], label: string): Promise<Map<string, string>> {
  const markers = scope.getByTestId('ward-marker')
  await expect(markers, label).toHaveCount(names.length)
  const slots = new Map<string, string>()
  const colours = new Set<string>()
  // Each ward once, in the order of the row (the session's persons), so the names are compared as a set.
  const texts = await markers.allInnerTexts()
  for (const name of names)
    expect(
      texts.filter((text) => text.includes(name)),
      `${label}: ${name}`,
    ).toHaveLength(1)
  for (const index of names.keys()) {
    const marker = markers.nth(index)
    await expect(marker, label).toBeVisible()
    const circle = marker.locator('[data-person-marker]')
    const slot = (await circle.getAttribute('data-person-marker')) ?? 'none'
    expect(slot, label).not.toBe('none')
    const { background } = await computed(circle)
    const { hue, saturation } = hueOf(background)
    // The palette's hues are 183°–321° (and a low-saturation slate): never yellow, amber, orange, green or red.
    if (saturation > 0.2) expect(hue >= 180 && hue <= 330, `${label}: ${background} hue ${String(hue)}`).toBe(true)
    slots.set((await marker.getAttribute('data-person-id')) ?? '', slot)
    colours.add(background)
  }
  expect(new Set(slots.values()).size, label).toBe(names.length)
  expect(colours.size, label).toBe(names.length)
  return slots
}

/** Every yellow (`--awaiting-bg`) element of the page sits in a waiting decision card or a warning tag (DD-VS05). */
async function expectYellowOnlyForDecisions(page: Page, label: string): Promise<void> {
  const awaiting = await resolvedColour(page, 'var(--awaiting-bg)')
  const strays = await page.evaluate((yellow) => {
    const probe = document.createElement('div')
    document.body.append(probe)
    const toRgb = (css: string) => {
      probe.style.backgroundColor = css
      return getComputedStyle(probe).backgroundColor
    }
    const target = toRgb(yellow)
    const found = [...document.querySelectorAll('main *')]
      .filter((element) => toRgb(getComputedStyle(element).backgroundColor) === target)
      .filter((element) => !element.closest('[data-decision="awaiting"], [data-status-tag="warning"]'))
      .map((element) => element.outerHTML.slice(0, 120))
    probe.remove()
    return found
  }, awaiting)
  expect(strays, label).toEqual([])
}

test('TEST-VS05 guardian Today, calendar, match page and ward page in the new look', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-vs05-b')
  try {
    const family = await familyFor(request, club)
    const today = calendarDate()
    const tomorrow = addDays(today, 1)
    const wards = [family.younger.firstName, family.elder.firstName]
    const match = await oneOff(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Mecz VS05',
      type: 'match',
      weekday: weekdayOf(tomorrow),
      fromDaysAhead: 1,
      start: '10:00',
      end: '11:30',
    })
    await oneOff(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening VS05',
      type: 'training',
      weekday: weekdayOf(tomorrow),
      fromDaysAhead: 1,
      start: '17:00',
      end: '18:30',
    })
    // The 16-year-old answers the match himself: under `guardian_confirm` it waits for the guardian.
    const own = await declare(request, family.elder.token, {
      occurrenceId: match.session.id,
      personId: family.elder.personId,
      declared: 'yes',
    })
    expect(own.status, JSON.stringify(own.body)).toBe(201)
    expect(own.body?.declarationStatus).toBe('pending_guardian')

    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    await prepareForAccessibilityScan(page)
    const violations: Record<string, unknown> = {}
    let calendarSlots = new Map<string, string>()
    let answered = false

    for (const locale of ['pl', 'en'] as const) {
      await page.setViewportSize({ width: 375, height: 812 })
      await switchLocale(page, request, club, locale)

      // --- Today: the band and the hero in the club colour, for a dark and a light club colour ---
      for (const [accent, foreground] of [
        [NAVY, '#ffffff'],
        [YELLOW, '#000000'],
      ] as const) {
        expect((await putSettings(request, club.adminToken, { accentColor: accent })).status).toBe(200)
        await page.goto('/club')
        const hero = page.getByTestId('club-today-session').filter({ hasText: 'Mecz VS05' })
        await expect(hero).toBeVisible()
        const heroColours = await computed(hero)
        expect(heroColours.background, `${locale} hero ${accent}`).toBe(rgbOf(accent))
        expect(heroColours.text, `${locale} hero ${accent}`).toBe(rgbOf(foreground))
        const clubName = await computed(page.getByTestId('club-today-club-name'))
        expect(clubName.text, `${locale} band ${accent}`).toBe(rgbOf(foreground))
      }
      await expect(page.getByTestId('club-today-tiles').locator(':scope > *')).toHaveCount(3)
      const hero = page.getByTestId('club-today-session').filter({ hasText: 'Mecz VS05' })
      await expectWardMarkers(hero, wards, `${locale} Today hero`)
      const matchRow = page.getByTestId('club-today-card').filter({ hasText: 'Mecz VS05' })
      const youngerOnToday = matchRow.locator(
        `[data-testid="club-today-person"][data-person-id="${family.younger.personId}"]`,
      )
      if (!answered) {
        await expect(youngerOnToday).toHaveAttribute('data-decision', 'awaiting')
        expect((await computed(youngerOnToday.locator('section'))).background).toBe(
          await resolvedColour(page, 'var(--awaiting-bg)'),
        )
      }
      // The waiting row of the attendance tile names the ward with the marker.
      await expect(page.getByTestId('club-today-pending').getByTestId('ward-marker')).toBeVisible()
      await expectYellowOnlyForDecisions(page, `${locale} Today`)
      await expectNoPageOverflow(page)
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `${locale} /club`, async () => {
          await expect(page.getByTestId('club-tile-calendar')).toBeVisible()
          await expect(page.getByTestId('club-today-session').first()).toBeVisible()
        }),
      )
      await switchColorScheme(page, 'light')
      await page.screenshot({ path: testInfo.outputPath(`today-${locale}.png`), fullPage: true })

      // --- The calendar: the four views, both markers on a guardian entry ---
      await page.goto('/club/calendar')
      for (const view of ['upcoming', 'day', 'week', 'month']) {
        const tab = page.getByTestId(`club-calendar-view-${view}`)
        await expect(tab).toBeVisible()
        expect((await tab.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      }
      await page.getByTestId('club-calendar-view-upcoming').click()
      await expect(page.getByTestId('club-calendar-view-upcoming')).toHaveAttribute('aria-current', 'page')
      const entry = page.getByTestId('calendar-item').filter({ hasText: 'Trening VS05' })
      await expect(entry.getByTestId('calendar-item-persons')).toBeVisible()
      calendarSlots = await expectWardMarkers(entry, wards, `${locale} calendar`)
      await expectYellowOnlyForDecisions(page, `${locale} calendar`)
      await expectNoPageOverflow(page)
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `${locale} /club/calendar`, async () => {
          await expect(page.getByTestId('calendar-item').first()).toBeVisible()
        }),
      )
      await switchColorScheme(page, 'light')
      await page.screenshot({ path: testInfo.outputPath(`calendar-${locale}.png`), fullPage: true })

      // Empty: a day without sessions is a card with the existing "Next day" action.
      await page.goto(`/club/calendar?range=day&date=${addDays(today, 20)}`)
      const empty = page.getByTestId('calendar-empty')
      await expect(empty).toHaveText(uiTextIn(locale, 'activities.club.calendar.emptyDay'))
      await expect(page.getByTestId('club-calendar-next-day')).toBeVisible()
      expect((await computed(empty.locator('xpath=..'))).background).toBe(await resolvedColour(page, 'var(--card)'))
      await expectNoPageOverflow(page)

      // Loading (a delayed read) and error (a failed read) of the calendar.
      await page.route('**/api/activities/calendar?*', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 2_000))
        await route.continue()
      })
      await page.goto('/club/calendar?range=upcoming')
      await expect(page.locator('main [aria-busy="true"][data-skeleton]').first()).toBeVisible()
      await expect(page.getByTestId('calendar-item').first()).toBeVisible()
      await page.unroute('**/api/activities/calendar?*')
      await page.route('**/api/activities/calendar?*', (route) =>
        route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"test"}' }),
      )
      await page.goto('/club/calendar?range=upcoming')
      await expect(page.getByText(uiTextIn(locale, 'activities.club.errors.calendar'))).toBeVisible()
      await expect(page.getByRole('button', { name: uiTextIn(locale, 'activities.club.actions.retry') })).toBeVisible()
      await expectNoPageOverflow(page)
      await page.unroute('**/api/activities/calendar?*')

      // --- The match page: yellow decision cards for the waiting answers, no counts for a guardian ---
      await page.goto('/club')
      await page.getByTestId('club-today-session').filter({ hasText: 'Mecz VS05' }).click()
      await expect(page.getByTestId('club-session-title')).toHaveText('Mecz VS05')
      await expect(page.getByTestId('club-session-summary')).toHaveCount(0)
      await expect(page.getByTestId('club-session-coach')).toHaveCount(0)
      const younger = page.getByTestId('club-session-person').filter({ hasText: family.younger.firstName })
      const elder = page.getByTestId('club-session-person').filter({ hasText: family.elder.firstName })
      await expect(elder).toHaveAttribute('data-decision', 'awaiting')
      for (const person of [younger, elder]) await expect(person.getByTestId('ward-marker')).toBeVisible()
      const sessionSlot = await younger
        .getByTestId('ward-marker')
        .locator('[data-person-marker]')
        .getAttribute('data-person-marker')
      expect(sessionSlot).toBe(calendarSlots.get(family.younger.personId))
      if (!answered) {
        await expect(younger).toHaveAttribute('data-decision', 'awaiting')
        for (const scheme of ['light', 'dark'] as const) {
          await switchColorScheme(page, scheme)
          expect((await computed(younger.locator('section'))).background, scheme).toBe(
            await resolvedColour(page, 'var(--awaiting-bg)'),
          )
        }
        await switchColorScheme(page, 'light')
        await expectYellowOnlyForDecisions(page, `${locale} match waiting`)
        await page.screenshot({ path: testInfo.outputPath(`match-waiting-${locale}.png`), fullPage: true })
        // The answer: the card turns white with a success band, announced in the card.
        // "Attending — Hania", not "Not attending — Hania".
        const attending = uiTextIn(locale, 'activities.club.actions.attending').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        await younger.getByRole('button', { name: new RegExp(`^${attending} `) }).click()
        answered = true
      }
      await expect(younger).toHaveAttribute('data-decision', 'decided')
      const card = younger.locator('section[data-decision="success"]')
      await expect(card).toBeVisible()
      expect((await computed(card)).background).toBe(await resolvedColour(page, 'var(--card)'))
      await expect(card.getByRole('status')).toHaveText(uiTextIn(locale, 'activities.club.declaration.attending'))
      await expectYellowOnlyForDecisions(page, `${locale} match answered`)
      await expectNoPageOverflow(page)
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `${locale} match`, async () => {
          await expect(page.getByTestId('club-session-title')).toBeVisible()
          await expect(page.getByTestId('club-session-person').first()).toBeVisible()
        }),
      )
      await switchColorScheme(page, 'light')
      await page.screenshot({ path: testInfo.outputPath(`match-answered-${locale}.png`), fullPage: true })

      // --- The ward page: the ward's marker beside the name, the same slot as elsewhere ---
      await page.goto(`/club/wards/${family.younger.personId}`)
      const wardMarker = page.locator('main').getByTestId('ward-marker')
      await expect(wardMarker).toBeVisible()
      expect(await wardMarker.locator('[data-person-marker]').getAttribute('data-person-marker')).toBe(
        calendarSlots.get(family.younger.personId),
      )
      await expectYellowOnlyForDecisions(page, `${locale} ward`)
      await expectNoPageOverflow(page)
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `${locale} ward`, async () => {
          await expect(page.locator('main h1')).toBeVisible()
        }),
      )
      await switchColorScheme(page, 'light')
      await page.screenshot({ path: testInfo.outputPath(`ward-${locale}.png`), fullPage: true })
    }
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
