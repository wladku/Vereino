import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { addDays, nextWeekday, zoneInstant } from '../_fixtures/activities'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanInColorSchemes,
  switchColorScheme,
} from '../_fixtures/axe'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { postInternalBooking, rentalPitch } from '../_fixtures/facilities'
import { addMembership, signedInStaff } from '../_fixtures/groups'
import { getMe, putMe } from '../_fixtures/members'
import { putSettings } from '../_fixtures/publication'
import { computed, contrast, resolvedColour, rgbOf } from '../_fixtures/style-refresh'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// TEST-VS06, slice "places / booking" (new app style spec, phase 3, M-11 and M-12, REQ-VS03, REQ-VS06, REQ-VS09;
// #2164). The integration app runs `VEREINO_STYLE_REFRESH=all`. Rafał coaches Żaki; the coordinator holds Boisko A on
// Saturday 12:00–13:30 with an internal booking. At 375 px, in `pl` and `en`, light and dark, with no overflow at 320 px:
// - `/club/places`: each place is a card with a 2 px border and its name in the display face (Manrope); the open link
//   is at least 44 px high;
// - `/club/places/[placeId]`: the busy slot on the day axis carries its kind's word and the diagonal stripe pattern
//   (a computed `background-image`), so it differs from a free hour (no pattern) by more than colour; its full text is
//   in the block's tooltip; the block is never yellow (hue outside 40°–70°); the current day chip is `--primary`
//   (selection is neutral, never the club colour);
// - the club header keeps the computed foreground for a dark (#0b2a5b) and a light (#ffd400) club colour;
// - the loading (delayed read), empty and error (500) states of both pages render; axe passes in both themes.
test.describe.configure({ timeout: 900_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const NAVY = '#0b2a5b'
const YELLOW = '#ffd400'
const CALENDAR_API = '**/api/facilities/calendar**'

type Locale = 'pl' | 'en'

/** The hue (0–360) of an `rgb(r, g, b)` colour; -1 for a grey. */
function hueOf(rgb: string): number {
  const [r = 0, g = 0, b = 0] = (rgb.match(/\d+/g) ?? []).slice(0, 3).map((part) => Number(part) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max - min < 0.02) return -1
  const delta = max - min
  const hue = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
  return (hue * 60 + 360) % 360
}

/** The computed `background-image` of an element. */
async function backgroundImage(target: Locator): Promise<string> {
  return target.evaluate((element) => getComputedStyle(element).backgroundImage)
}

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
}

test('TEST-VS06 coach places and booking in the new look', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'test-vs06p')
  try {
    const admin = club.adminToken
    const setup = await rentalPitch(request, club)
    const today = calendarDate()
    const rafal = await signedInStaff(request, club, { firstName: 'Rafał', lastName: 'Trener', role: 'coach' })
    await addMembership(request, admin, {
      groupId: setup.zaki,
      personId: rafal.personId,
      role: 'coach',
      validFrom: addDays(today, -30),
    })
    const saturday = nextWeekday(addDays(today, 3), 'SA')
    const sunday = addDays(saturday, 1)
    const meeting = await postInternalBooking(request, setup.coordinator, {
      placeId: setup.pitch,
      startsAt: zoneInstant(saturday, '12:00'),
      endsAt: zoneInstant(saturday, '13:30'),
      sectionId: setup.academy,
      purpose: 'Zebranie zarządu',
    })
    expect(meeting.status, JSON.stringify(meeting.body)).toBe(201)
    const meetingId = String(meeting.body?.id)

    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    // Signing in the browser sets a new password, so Rafał's API calls below use a fresh token.
    const password = await signInBrowser(page, request, club, rafal.userId, rafal.email)
    const rafalToken = await getAuthToken(request, rafal.email, password)
    const placePath = `/club/places/${setup.pitch}`
    const violations: Record<string, unknown> = {}

    // The club header for a dark and a light club colour, in both themes.
    for (const [accent, foreground] of [
      [NAVY, '#ffffff'],
      [YELLOW, '#000000'],
    ] as const) {
      expect((await putSettings(request, admin, { accentColor: accent })).status).toBe(200)
      await page.goto('/club/places')
      await expect(page.getByTestId(`club-places-card-${setup.pitch}`)).toBeVisible()
      for (const scheme of ['light', 'dark'] as const) {
        await switchColorScheme(page, scheme)
        const colours = await computed(page.getByTestId('club-header-bar'))
        expect(colours.background, `${accent} ${scheme}`).toBe(rgbOf(accent))
        expect(colours.text, `${accent} ${scheme}`).toBe(rgbOf(foreground))
        expect(contrast(colours.background, colours.text)).toBeGreaterThanOrEqual(4.5)
        await shot(page, testInfo, `places-${accent.slice(1)}-${scheme}`)
      }
      await switchColorScheme(page, 'light')
    }

    for (const locale of ['en', 'pl'] as Locale[]) {
      const me = await getMe(request, rafalToken)
      const saved = await putMe(request, rafalToken, { preferredLocale: locale }, me.body?.person.updatedAt)
      expect(saved.status, JSON.stringify(saved.body)).toBe(200)

      // `/club/places`: the place card, its heading in the display face, a 44 px open link.
      await page.goto('/club/places')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      const card = page.getByTestId(`club-places-card-${setup.pitch}`)
      await expect(card).toContainText('Boisko A')
      expect(await card.evaluate((element) => getComputedStyle(element).borderTopWidth)).toBe('2px')
      expect((await computed(card.getByRole('heading', { level: 2 }))).fontFamily.toLowerCase()).toContain('manrope')
      const open = page.getByTestId(`club-places-open-${setup.pitch}`)
      expect((await open.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      for (const scheme of ['light', 'dark'] as const) {
        await switchColorScheme(page, scheme)
        await shot(page, testInfo, `places-${locale}-${scheme}`)
      }
      await switchColorScheme(page, 'light')
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
      if (locale === 'pl') {
        Object.assign(
          violations,
          await scanInColorSchemes(page, testInfo, `/club/places ${locale}`, async () => {
            await expect(card).toBeVisible()
          }),
        )
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
      }

      // The place's Saturday: the busy slot with its word and the stripe pattern; a free hour without it.
      await page.goto(`${placePath}?range=day&date=${saturday}`)
      const block = page.getByTestId(`facilities-axis-entry-${meetingId}`)
      await expect(block).toBeVisible()
      await expect(block).toHaveAttribute('data-busy-pattern', 'true')
      await expect(block.locator('[data-entry-word]')).toHaveText(uiTextIn(locale, 'facilities.places.kind.booking'))
      await expect(block).toHaveAttribute('title', /Zebranie zarządu/)
      const free = page.getByTestId('facilities-axis-hour-09:00')
      await expect(free).toBeVisible()
      for (const scheme of ['light', 'dark'] as const) {
        await switchColorScheme(page, scheme)
        expect(await backgroundImage(block), `${locale} ${scheme}`).toContain('repeating-linear-gradient')
        expect(await backgroundImage(free), `${locale} ${scheme}`).toBe('none')
        const hue = hueOf((await computed(block)).background)
        expect(hue >= 40 && hue <= 70, `${locale} ${scheme}: busy block hue ${String(hue)}`).toBe(false)
        expect((await computed(page.getByTestId('club-place-title'))).fontFamily.toLowerCase()).toContain('manrope')
        await shot(page, testInfo, `place-day-${locale}-${scheme}`)
      }
      await switchColorScheme(page, 'light')
      await expect(page.getByTestId(`facilities-day-entry-${meetingId}`)).toContainText('Zebranie zarządu')
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
      if (locale === 'pl') {
        Object.assign(
          violations,
          await scanInColorSchemes(page, testInfo, `${placePath} ${locale}`, async () => {
            await expect(block).toBeVisible()
          }),
        )
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
      }
    }

    // Selection is neutral: today's day chip (the current one) is `--primary`, never the club colour.
    await page.goto(`${placePath}?range=day&date=${today}`)
    const chip = page.getByTestId(`facilities-calendar-day-${today}`)
    await expect(chip).toHaveAttribute('aria-current', 'date')
    expect((await computed(chip)).background).toBe(await resolvedColour(page, 'var(--primary)'))

    // Empty: a day without entries shows the list's empty text on a card.
    await page.goto(`${placePath}?range=day&date=${sunday}`)
    const noEntries = page.getByTestId('facilities-day-entries-empty')
    await expect(noEntries).toBeVisible()
    Object.assign(
      violations,
      await scanInColorSchemes(page, testInfo, `${placePath} empty day`, async () => {
        await expect(noEntries).toBeVisible()
      }),
    )
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await expectNoPageOverflow(page)
    await page.setViewportSize({ width: 375, height: 812 })

    // Loading and error of both pages; the empty place list.
    const states = [
      { path: '/club/places', loadingId: 'club-places-loading', errorKey: 'facilities.places.errors.load' },
      {
        path: `${placePath}?range=day&date=${saturday}`,
        loadingId: 'club-place-loading',
        errorKey: 'facilities.places.errors.loadPlace',
      },
    ]
    for (const state of states) {
      let release: () => void = () => undefined
      const held = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route(CALENDAR_API, async (route) => {
        await held
        // The page may have moved on (or the route been removed) by the time the read is released.
        await route.continue().catch(() => undefined)
      })
      await page.goto(state.path)
      await expect(page.getByTestId(state.loadingId), state.path).toBeVisible()
      await shot(page, testInfo, `loading${state.path.split('?')[0].replaceAll('/', '_')}`)
      release()
      await page.unroute(CALENDAR_API)

      await page.route(CALENDAR_API, (route) => route.fulfill({ status: 500, json: { error: 'boom' } }))
      await page.goto(state.path)
      await expect(page.getByText(uiText(state.errorKey)).first(), state.path).toBeVisible()
      await expect(page.getByRole('button', { name: uiText('facilities.places.retry') }).first()).toBeVisible()
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `${state.path} error`, async () => {
          await expect(page.getByText(uiText(state.errorKey)).first()).toBeVisible()
        }),
      )
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
      await page.unroute(CALENDAR_API)
    }

    await page.route(CALENDAR_API, (route) =>
      route.fulfill({ status: 200, json: { timeZone: 'Europe/Warsaw', places: [], days: [], entries: [] } }),
    )
    await page.goto('/club/places')
    const empty = page.getByTestId('club-places-empty')
    await expect(empty).toBeVisible()
    for (const scheme of ['light', 'dark'] as const) {
      await switchColorScheme(page, scheme)
      await shot(page, testInfo, `places-empty-${scheme}`)
    }
    Object.assign(
      violations,
      await scanInColorSchemes(page, testInfo, '/club/places empty', async () => {
        await expect(empty).toBeVisible()
      }),
    )
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await expectNoPageOverflow(page)
    await page.unroute(CALENDAR_API)

    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
