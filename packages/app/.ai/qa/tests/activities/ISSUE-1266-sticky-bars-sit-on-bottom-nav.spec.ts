import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { addDays, createActivity, getOccurrence, moveOccurrence } from '../_fixtures/activities'
import { addParticipants, familyFor, sessionsOf } from '../_fixtures/attendance'
import { calendarDate, createClub, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'

// Issue #1266: on a phone the sticky action bars of the member pages sit on the fixed bottom navigation, with no gap
// (before the fix the attendance bar floated 31 px above it at `bottom-24` and rows showed through the gap) and no
// overlap (the password and leave bars at `bottom-16` slid under a navigation grown by the safe-area inset). Every bar
// uses `bottom-(--member-nav-height)` from `vereino-tokens.css`; this test measures two of them against the navigation.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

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

type Edges = { barBottom: number; navTop: number; navHeight: number }

/** The bottom edge of the sticky bar and the top edge of the member bottom navigation, in viewport px. */
async function edges(page: Page, barTestId: string): Promise<Edges> {
  return page.evaluate((testId) => {
    const bar = document.querySelector(`[data-testid="${testId}"]`)
    const nav = document.querySelector('[data-testid="club-bottom-bar"]')
    if (!bar || !nav) throw new Error(`[test] ${testId} or the bottom navigation is missing`)
    const navRect = nav.getBoundingClientRect()
    return { barBottom: bar.getBoundingClientRect().bottom, navTop: navRect.top, navHeight: navRect.height }
  }, barTestId)
}

/** Scrolls to the top of the long page, so the sticky bar is stuck at the bottom of the viewport, not in its slot. */
async function scrollTop(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.scrollTo(0, 0)
  })
}

test('ISSUE-1266 the sticky attendance and password bars touch the top of the bottom navigation at 375 px', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1266')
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
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 375, height: 812 })

    // Attendance (was `bottom-24`: 31 px gap).
    await page.goto(`/club/occurrences/${trainingId}/attendance`)
    await expect(page.getByTestId('club-attendance-row')).toHaveCount(11)
    const bar = page.getByTestId('club-attendance-actions')
    await expect(bar).toBeVisible()
    await expect(bar).toHaveCSS('position', 'sticky')
    await scrollTop(page)
    const attendance = await edges(page, 'club-attendance-actions')
    // The navigation is its border (1 px), `py-1` and the 56 px tabs, with no safe-area inset in this browser.
    expect(Math.round(attendance.navHeight), JSON.stringify(attendance)).toBe(65)
    expect(Math.abs(attendance.barBottom - attendance.navTop), JSON.stringify(attendance)).toBeLessThanOrEqual(1)

    // Password (was `bottom-16`): a short viewport makes the form longer than the screen, so its bar is stuck too.
    await page.setViewportSize({ width: 375, height: 420 })
    await page.goto('/club/profile/password')
    const save = page.getByTestId('club-password-save')
    await expect(save).toBeVisible()
    await scrollTop(page)
    const password = await page.evaluate(() => {
      const button = document.querySelector('[data-testid="club-password-save"]')
      const holder = button?.parentElement
      const nav = document.querySelector('[data-testid="club-bottom-bar"]')
      if (!button || !holder || !nav) throw new Error('[test] the password bar or the bottom navigation is missing')
      return {
        position: getComputedStyle(holder).position,
        barBottom: holder.getBoundingClientRect().bottom,
        saveBottom: button.getBoundingClientRect().bottom,
        navTop: nav.getBoundingClientRect().top,
      }
    })
    expect(password.position).toBe('sticky')
    expect(Math.abs(password.barBottom - password.navTop), JSON.stringify(password)).toBeLessThanOrEqual(1)
    expect(password.saveBottom, JSON.stringify(password)).toBeLessThan(password.navTop)
  } finally {
    await club.cleanup()
  }
})
