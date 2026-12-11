import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { addDays, createActivity, getOccurrence, moveOccurrence } from '../_fixtures/activities'
import { addParticipants, familyFor, sessionsOf } from '../_fixtures/attendance'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanBlockingViolations,
  switchColorScheme,
} from '../_fixtures/axe'
import { calendarDate, createClub, type Club } from '../_fixtures/club'
import { updateClubSettings } from '../_fixtures/members'
import { signInBrowser } from '../_fixtures/club-structure'

// Issue #1464: the coach's attendance list on a 375 px phone. Each child is one compact block — the name and the tags
// on one line, the three marks "present / absent / late" as one segmented row of equal 44 px buttons (still a radio
// group) — so a child takes at most about 110 px; the sticky bar holds "Save" and "Close session" on one row, the
// quick fill moved above the list; at the page end the last child and "Cancel session" are not covered by the bar or
// the bottom navigation. Checked in English and Polish, the axe scan in light and dark.
test.use({ timezoneId: 'Europe/Warsaw' })

// "About 110 px" (#1464): the name line, one line of tags when they do not fit beside it, and the 44 px marks.
const MAX_ROW_PX = 115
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

type Layout = {
  rowHeights: number[]
  /** Per row: the distinct rounded tops of its three marks (one value = one row) and their smallest height. */
  markTops: number[][]
  markMinHeight: number
  clearMinSize: number
  barButtonTops: number[]
  barButtonMinHeight: number
  barHeight: number
}

async function layout(page: Page): Promise<Layout> {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-testid="club-attendance-row"]')]
    const marks = rows.map((row) =>
      [...row.querySelectorAll('[role="radio"]')].map((radio) => radio.getBoundingClientRect()),
    )
    const clears = rows.flatMap((row) =>
      [...row.querySelectorAll('button:not([role])')].map((button) => button.getBoundingClientRect()),
    )
    const bar = document.querySelector('[data-testid="club-attendance-actions"]')
    if (!bar) throw new Error('[test] the action bar is missing')
    const barButtons = [...bar.querySelectorAll('button')].map((button) => button.getBoundingClientRect())
    return {
      rowHeights: rows.map((row) => Math.round(row.getBoundingClientRect().height)),
      markTops: marks.map((rects) => [...new Set(rects.map((rect) => Math.round(rect.top)))]),
      markMinHeight: Math.min(...marks.flat().map((rect) => rect.height)),
      clearMinSize: clears.length ? Math.min(...clears.flatMap((rect) => [rect.width, rect.height])) : Infinity,
      barButtonTops: [...new Set(barButtons.map((rect) => Math.round(rect.top)))],
      barButtonMinHeight: Math.min(...barButtons.map((rect) => rect.height)),
      barHeight: Math.round(bar.getBoundingClientRect().height),
    }
  })
}

test('ISSUE-1464 the attendance list on a 375 px phone: compact rows, one-row marks and a one-row sticky bar', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-1464')
  try {
    const family = await familyFor(request, club)
    // Eleven participants of Żaki: the list is longer than the screen, so the bar is stuck over the rows.
    await addParticipants(request, club, family.zaki, 8)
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

    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.setViewportSize({ width: 375, height: 812 })
    const rows = page.getByTestId('club-attendance-row')

    for (const locale of ['en', 'pl'] as const) {
      // The club's default locale and the cookie agree (the coach has no preferred one, DD-34), as in TEST-C13.
      expect((await updateClubSettings(request, club.adminToken, { defaultLocale: locale })).status).toBe(200)
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL ?? 'http://localhost:3000' }])
      await page.goto(`/club/occurrences/${trainingId}/attendance`)
      await expect(rows).toHaveCount(11)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      // One row marked, so the "Clear" button shows; its slot is reserved, so the row keeps its height.
      await rows.first().getByRole('radio').nth(2).check()
      await expect(page.getByRole('radio', { checked: true })).toHaveCount(1)

      const measured = await layout(page)
      const detail = JSON.stringify(measured)
      for (const height of measured.rowHeights) expect(height, detail).toBeLessThanOrEqual(MAX_ROW_PX)
      for (const tops of measured.markTops) expect(tops, detail).toHaveLength(1)
      expect(measured.markMinHeight, detail).toBeGreaterThanOrEqual(MIN_TARGET_PX)
      expect(measured.clearMinSize, detail).toBeGreaterThanOrEqual(MIN_TARGET_PX)
      expect(measured.barButtonTops, detail).toHaveLength(1)
      expect(measured.barButtonMinHeight, detail).toBeGreaterThanOrEqual(MIN_TARGET_PX)
      // One row of 44 px buttons, `py-3` and the border.
      expect(measured.barHeight, detail).toBeLessThanOrEqual(MIN_TARGET_PX + 24 + 2)
      await testInfo.attach(`attendance-375-${locale}`, {
        body: await page.screenshot({ fullPage: true, animations: 'disabled' }),
        contentType: 'image/png',
      })

      // At the page end nothing is under the bar or the bottom navigation.
      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight)
      })
      const end = await page.evaluate(() => {
        const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect() ?? null
        const last = [...document.querySelectorAll('[data-testid="club-attendance-row"]')]
          .at(-1)
          ?.getBoundingClientRect()
        return {
          lastRowBottom: last?.bottom ?? null,
          barTop: rect('[data-testid="club-attendance-actions"]')?.top ?? null,
          cancelBottom: rect('[data-testid="club-session-cancel"]')?.bottom ?? null,
          navTop: rect('[data-testid="club-bottom-bar"]')?.top ?? null,
        }
      })
      const endDetail = JSON.stringify(end)
      expect(end.lastRowBottom, endDetail).not.toBeNull()
      expect(end.lastRowBottom ?? 0, endDetail).toBeLessThanOrEqual((end.barTop ?? 0) + 0.5)
      if (end.cancelBottom !== null) expect(end.cancelBottom, endDetail).toBeLessThanOrEqual((end.navTop ?? 0) + 0.5)
    }

    // No sideways scroll at 375 px; axe clean in light and dark (the ISSUE-1210 checks), one row still marked.
    await expectNoPageOverflow(page, 375)
    await page.setViewportSize({ width: 375, height: 812 })
    const problems: Record<string, unknown> = {}
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.reload()
      await expect(rows).toHaveCount(11)
      await rows.first().getByRole('radio').first().check()
      await switchColorScheme(page, scheme)
      const blocking = await scanBlockingViolations(page, testInfo, { platformBaseline: true })
      if (blocking.length > 0) problems[scheme] = blocking
    }
    expect(problems).toEqual({})
  } finally {
    await club.cleanup()
  }
})
