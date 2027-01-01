import { expect, test, type APIRequestContext, type Locator, type Page, type TestInfo } from '@playwright/test'
import { addDays, createActivity, getOccurrence, moveOccurrence } from '../_fixtures/activities'
import { addParticipants, familyFor, sessionsOf } from '../_fixtures/attendance'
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
import { computed, contrast, resolvedColour, rgbOf } from '../_fixtures/style-refresh'
import { uiText } from '../_fixtures/ui-text'

// TEST-VS06, slice "coach Today and attendance" (new app style spec, phase 3, REQ-VS03, REQ-VS06, REQ-VS09; #2164). The
// integration app runs `VEREINO_STYLE_REFRESH=all`. The coach of Żaki has a training that started ten minutes ago (the
// list is open) and a match tomorrow. At 375 px, in `pl` and `en`, light and dark, with no overflow at 320 px:
// - Today (M-02, coach parts): the first coach session is the hero in the club colour with the declared counts, its
//   text the computed foreground at ≥ 4.5:1 for a dark (#0b2a5b) and a light (#ffd400) club colour; the next session
//   follows under "Later";
// - attendance list (M-05): the header counts the marked persons; every mark is at least 44 px high; a chosen mark
//   carries its status colour and icon — present success, absent error, late neutral with `Timer`, never the yellow of
//   "waits for you"; the sticky save bar is not covered by the bottom navigation; no "mark everyone present" is added;
// - attendance groups: the list on a card; its loading, empty and error states.
// The loading and error states of the attendance list render; axe passes in both themes on every page.
test.describe.configure({ timeout: 900_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const NAVY = '#0b2a5b'
const YELLOW = '#ffd400'
const MIN_TARGET_PX = 44

/** Moves the session (as the administrator) to have started `minutes` ago, for 90 minutes, so check-off is open. */
async function startedAgo(request: APIRequestContext, club: Club, id: string, minutes: number): Promise<void> {
  const current = await getOccurrence(request, club.adminToken, id)
  expect(current.status, JSON.stringify(current.body)).toBe(200)
  const startAt = new Date(Date.now() - minutes * 60_000)
  const endAt = new Date(startAt.getTime() + 90 * 60_000)
  const moved = await moveOccurrence(
    request,
    club.adminToken,
    id,
    { startAt: startAt.toISOString(), endAt: endAt.toISOString() },
    current.body?.updatedAt,
  )
  expect(moved.status, JSON.stringify(moved.body)).toBe(200)
}

/** The club's default locale and the cookie agree (the coach has no preferred one, DD-34), as in ISSUE-1464. */
async function setCoachLocale(page: Page, request: APIRequestContext, club: Club, locale: 'pl' | 'en'): Promise<void> {
  expect((await updateClubSettings(request, club.adminToken, { defaultLocale: locale })).status).toBe(200)
  await page
    .context()
    .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL ?? 'http://localhost:3000' }])
}

/** The background of an element as `rgb(...)`, compared with a CSS value resolved on the page. */
async function backgroundIs(page: Page, target: Locator, css: string): Promise<boolean> {
  const [actual, expected] = [(await computed(target)).background, await resolvedColour(page, css)]
  return actual === expected
}

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
}

test('TEST-VS06 coach Today, attendance list and attendance groups in the new look', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-vs06a')
  try {
    const family = await familyFor(request, club)
    await addParticipants(request, club, family.zaki, 3)
    const training = await createActivity(request, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening poranny',
      type: 'training',
      coachPersonId: family.coach.personId,
      startsOn: addDays(calendarDate(), 1),
      startTime: '07:00',
      endTime: '08:30',
    })
    const trainingId = (await sessionsOf(request, club, training.id)).at(0)?.id
    if (!trainingId) throw new Error('[test] the training has no session')
    await startedAgo(request, club, trainingId, 10)
    await createActivity(request, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Mecz ligowy',
      type: 'match',
      coachPersonId: family.coach.personId,
      startsOn: addDays(calendarDate(), 1),
      startTime: '18:00',
      endTime: '19:30',
    })

    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    const violations: Record<string, unknown> = {}

    // Today: the coach hero in the club colour, for a dark and a light club colour, in both themes.
    for (const [accent, foreground] of [
      [NAVY, '#ffffff'],
      [YELLOW, '#000000'],
    ] as const) {
      expect((await putSettings(request, club.adminToken, { accentColor: accent })).status).toBe(200)
      await page.goto('/club')
      const counts = page.getByTestId('club-today-coach-counts')
      await expect(counts).toBeVisible()
      await expect(page.getByTestId('club-today-coach-later')).toBeVisible()
      for (const scheme of ['light', 'dark'] as const) {
        await switchColorScheme(page, scheme)
        const hero = counts.locator('xpath=..')
        const colours = await computed(hero)
        expect(colours.background, `${accent} ${scheme}`).toBe(rgbOf(accent))
        expect(colours.text, `${accent} ${scheme}`).toBe(rgbOf(foreground))
        expect(contrast(colours.background, colours.text)).toBeGreaterThanOrEqual(4.5)
        expect((await computed(counts)).text, `${accent} ${scheme} counts`).toBe(rgbOf(foreground))
        await shot(page, testInfo, `today-${accent.slice(1)}-${scheme}`)
      }
      await switchColorScheme(page, 'light')
    }
    Object.assign(
      violations,
      await scanInColorSchemes(page, testInfo, '/club coach', async () => {
        await expect(page.getByTestId('club-today-coach-counts')).toBeVisible()
      }),
    )
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await expectNoPageOverflow(page)
    await page.setViewportSize({ width: 375, height: 812 })

    // The attendance list in both languages and themes.
    const rows = page.getByTestId('club-attendance-row')
    for (const locale of ['pl', 'en'] as const) {
      await setCoachLocale(page, request, club, locale)
      await page.goto(`/club/occurrences/${trainingId}/attendance`)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      // Żaki's three children of the family fixture and the three added participants.
      const total = 6
      await expect(rows).toHaveCount(total)
      const counter = page.getByTestId('club-attendance-counter')
      await expect(counter).toBeVisible()
      await expect(counter).toHaveAttribute('data-marked', '0')
      await expect(counter).toContainText(`0/${String(total)}`)
      await expect(counter).toContainText(uiText('activities.club.attendance.counter'))

      const first = rows.nth(0)
      const second = rows.nth(1)
      const third = rows.nth(2)
      await first.locator('[data-actual="late"]').click()
      await second.locator('[data-actual="present"]').click()
      await third.locator('[data-actual="absent"]').click()
      await expect(counter).toHaveAttribute('data-marked', '3')
      await expect(counter).toContainText(`3/${String(total)}`)

      // Every mark at least 44 px (46 px in the new look).
      const heights = await page
        .locator('[data-testid="club-attendance-row"] [role="radio"]')
        .evaluateAll((radios) => radios.map((radio) => radio.getBoundingClientRect().height))
      for (const height of heights) expect(height).toBeGreaterThanOrEqual(MIN_TARGET_PX)

      for (const scheme of ['light', 'dark'] as const) {
        await switchColorScheme(page, scheme)
        const late = first.locator('[data-actual="late"]')
        const present = second.locator('[data-actual="present"]')
        const absent = third.locator('[data-actual="absent"]')
        // Late is neutral with its Timer icon, never the yellow of "waits for you" (DD-VS05).
        expect(await backgroundIs(page, late, 'var(--status-neutral-bg)'), `late ${scheme}`).toBe(true)
        expect(await backgroundIs(page, late, 'var(--awaiting-bg)'), `late ${scheme}`).toBe(false)
        expect(await backgroundIs(page, late, 'var(--status-warning-bg)'), `late ${scheme}`).toBe(false)
        await expect(late.locator('svg.lucide-timer')).toHaveCount(1)
        expect(await backgroundIs(page, present, 'var(--status-success-bg)'), `present ${scheme}`).toBe(true)
        await expect(present.locator('svg')).toHaveCount(1)
        expect(await backgroundIs(page, absent, 'var(--status-error-bg)'), `absent ${scheme}`).toBe(true)
        await expect(absent.locator('svg')).toHaveCount(1)
        await shot(page, testInfo, `attendance-${locale}-${scheme}`)
      }
      await switchColorScheme(page, 'light')

      // The sticky save bar sits on the bottom navigation, never under it.
      const placement = await page.evaluate(() => {
        const bar = document.querySelector('[data-testid="club-attendance-actions"]')?.getBoundingClientRect()
        const nav = document.querySelector('[data-testid="club-bottom-bar"]')?.getBoundingClientRect()
        return { barBottom: bar?.bottom ?? null, navTop: nav?.top ?? null }
      })
      expect(placement.barBottom, JSON.stringify(placement)).not.toBeNull()
      expect(placement.barBottom ?? 0, JSON.stringify(placement)).toBeLessThanOrEqual((placement.navTop ?? 0) + 0.5)
    }
    Object.assign(
      violations,
      await scanInColorSchemes(page, testInfo, '/club/occurrences/[id]/attendance', async () => {
        await expect(rows.first()).toBeVisible()
        await rows.first().locator('[data-actual="late"]').click()
      }),
    )
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await expectNoPageOverflow(page)
    await page.setViewportSize({ width: 375, height: 812 })

    // The attendance list's loading and error states.
    const attendanceApi = `**/api/activities/occurrences/${trainingId}/attendance`
    let release = (): void => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(attendanceApi, async (route) => {
      await held
      // The page may have moved on (or the route been removed) by the time the read is released.
      await route.continue().catch(() => undefined)
    })
    await page.goto(`/club/occurrences/${trainingId}/attendance`)
    await expect(page.locator('main [data-skeleton]').first()).toBeVisible()
    release()
    await page.unroute(attendanceApi)
    await page.route(attendanceApi, (route) => route.fulfill({ status: 500, json: { error: 'boom' } }))
    await page.goto(`/club/occurrences/${trainingId}/attendance`)
    await expect(page.getByText(uiText('activities.club.errors.attendance')).first()).toBeVisible()
    await expect(page.getByRole('button', { name: uiText('activities.club.actions.retry') }).first()).toBeVisible()
    await expectNoPageOverflow(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.unroute(attendanceApi)

    // Attendance groups: the list, then its loading, empty and error states.
    await page.goto('/club/attendance')
    await expect(page.getByTestId('attendance-groups-list')).toBeVisible()
    await expect(page.getByTestId('attendance-groups-row').first()).toBeVisible()
    await shot(page, testInfo, 'attendance-groups')
    Object.assign(
      violations,
      await scanInColorSchemes(page, testInfo, '/club/attendance', async () => {
        await expect(page.getByTestId('attendance-groups-list')).toBeVisible()
      }),
    )
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await expectNoPageOverflow(page)
    await page.setViewportSize({ width: 375, height: 812 })

    const groupsApi = '**/api/activities/attendance-stats/groups?**'
    let releaseGroups = (): void => undefined
    const heldGroups = new Promise<void>((resolve) => {
      releaseGroups = resolve
    })
    await page.route(groupsApi, async (route) => {
      await heldGroups
      // The page may have moved on (or the route been removed) by the time the read is released.
      await route.continue().catch(() => undefined)
    })
    await page.goto('/club/attendance')
    await expect(page.locator('main [data-skeleton]').first()).toBeVisible()
    releaseGroups()
    await page.unroute(groupsApi)

    await page.route(groupsApi, (route) =>
      route.fulfill({
        status: 200,
        json: { items: [], total: 0, page: 1, pageSize: 50, totalPages: 0, sections: [] },
      }),
    )
    await page.goto('/club/attendance')
    const empty = page.getByTestId('attendance-groups-empty')
    await expect(empty).toBeVisible()
    Object.assign(
      violations,
      await scanInColorSchemes(page, testInfo, '/club/attendance empty', async () => {
        await expect(empty).toBeVisible()
      }),
    )
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await page.unroute(groupsApi)

    await page.route(groupsApi, (route) => route.fulfill({ status: 500, json: { error: 'boom' } }))
    await page.goto('/club/attendance')
    await expect(page.getByText(uiText('activities.attendanceStats.errors.load')).first()).toBeVisible()
    Object.assign(
      violations,
      await scanInColorSchemes(page, testInfo, '/club/attendance error', async () => {
        await expect(page.getByText(uiText('activities.attendanceStats.errors.load')).first()).toBeVisible()
      }),
    )
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await expectNoPageOverflow(page)
    await page.unroute(groupsApi)

    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
