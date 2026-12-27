import { expect, test, type APIRequestContext } from '@playwright/test'
import { addDays, createActivity, safeDay, weekdayOf } from '../_fixtures/activities'
import { familyFor } from '../_fixtures/attendance'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'

// Issue #1270 (training outlines spec M-O5): the coach's outline list on the phone lists the session outlines by session
// date, the next session first, and reaches every row beyond one page. Żaki train twice a week (two weekly activities,
// five sessions each); a series outline on each gives ten session copies whose `updated_at` is shared per series, so
// the old last-change order grouped them by series in an arbitrary order. `sortField=sessionDate` lists the ten copies
// in date order on every page and on every load, then the outlines attached to no session. With 41 own outlines the
// "All" view holds more than one page (50): the phone list shows the count and "Show more" loads the rest. Season plan
// and inspection pack spec phase 3 (*Outline list* → "Filter by returned"; #2028): three copies returned by the
// coordinator are all the list shows filtered by "Returned", still in session-date order, each with its status.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type Item = { id: string; occurrenceId: string | null; sessionDate: string | null }
type Listed = { items?: Item[]; total?: number; page?: number; totalPages?: number }

const content = (topic: string) => ({
  language: 'pl',
  topic,
  goal: 'Prowadzenie piłki',
  ageCategory: 'U9',
  durationMinutes: 60,
  parts: { warm_up: [{ name: 'Berek', minutes: 10 }], main: [{ name: 'Rondo', minutes: 30 }], cool_down: [] },
})

async function list(request: APIRequestContext, token: string, query: string): Promise<Listed> {
  const result = await call<Listed>(request, 'GET', `/api/training/outlines?${query}`, token)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body ?? {}
}

test('ISSUE-1270 the outline list orders sessions by date and reaches every page on the phone', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1270')
  try {
    const family = await familyFor(request, club)
    const coordinator = family.academyCoordinator.token
    const coach = family.coach.token
    const first = safeDay(undefined, 3)
    const second = addDays(first, 3)
    for (const [name, startsOn] of [
      ['Trening Żaków A', first],
      ['Trening Żaków B', second],
    ] as const) {
      const activity = await createActivity(request, club.adminToken, {
        groupId: family.zaki,
        name,
        type: 'training',
        placeId: family.pitch,
        coachPersonId: family.coach.personId,
        recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(startsOn)};UNTIL=${addDays(startsOn, 28).replace(/-/g, '')}`,
        startsOn,
        startTime: '17:00',
        endTime: '18:00',
      })
      const series = await call<{ copyIds: string[] }>(request, 'POST', '/api/training/outlines', coordinator, {
        data: { ...content(`Cykl ${name}`), activityId: activity.id },
      })
      expect(series.status, JSON.stringify(series.body)).toBe(201)
      expect(series.body?.copyIds).toHaveLength(5)
    }
    const expectedDates = [0, 7, 14, 21, 28].flatMap((days) => [addDays(first, days), addDays(second, days)]).sort()

    // --- "Sessions" by session date, page by page: the ten copies in date order, the next session first ---
    const pages: Item[] = []
    for (const pageNo of [1, 2, 3]) {
      const body = await list(request, coach, `view=sessions&sortField=sessionDate&pageSize=4&page=${String(pageNo)}`)
      expect(body.total).toBe(10)
      expect(body.totalPages).toBe(3)
      pages.push(...(body.items ?? []))
    }
    expect(pages.map((item) => item.sessionDate)).toEqual(expectedDates)
    expect(new Set(pages.map((item) => item.id)).size).toBe(10)

    // --- Own outlines attached nowhere: "All" holds more than one page ---
    for (let index = 1; index <= 41; index += 1) {
      const own = await call(request, 'POST', '/api/training/outlines', coach, {
        data: content(`Własny konspekt ${String(index).padStart(2, '0')}`),
      })
      expect(own.status, JSON.stringify(own.body)).toBe(201)
    }
    const all = await list(request, coach, 'sortField=sessionDate&pageSize=100')
    const allIds = (all.items ?? []).map((item) => item.id)
    expect(all.total).toBeGreaterThan(50)
    expect(allIds).toHaveLength(all.total as number)
    // The session copies first, in date order; then the outlines attached to no session.
    expect((all.items ?? []).slice(0, 10).map((item) => item.sessionDate)).toEqual(expectedDates)
    expect((all.items ?? []).slice(10).every((item) => item.occurrenceId === null)).toBe(true)
    // Two loads agree, and the default (last change) order is stable too.
    expect((await list(request, coach, 'sortField=sessionDate&pageSize=100')).items?.map((item) => item.id)).toEqual(
      allIds,
    )
    const byChange = (await list(request, coach, 'sortField=updatedAt&sortDir=desc&pageSize=100')).items ?? []
    expect((await list(request, coach, 'sortField=updatedAt&sortDir=desc&pageSize=100')).items).toEqual(byChange)

    // --- Filter by returned (#2028): the coordinator returns three copies; the filter keeps the session-date order ---
    const toReturn = [pages[1], pages[4], pages[7]]
    for (const item of toReturn) {
      const sent = await call<{ updatedAt?: string }>(
        request,
        'POST',
        `/api/training/outlines/${item.id}/submit`,
        coach,
        {
          data: {},
        },
      )
      expect(sent.status, JSON.stringify(sent.body)).toBe(200)
      const back = await call(request, 'POST', `/api/training/outlines/${item.id}/review`, coordinator, {
        data: { decision: 'return', note: 'Dodaj część końcową', updatedAt: sent.body?.updatedAt },
      })
      expect(back.status, JSON.stringify(back.body)).toBe(200)
    }
    const returnedIds = toReturn.map((item) => item.id)
    const filtered = await list(request, coach, 'reviewStatus=returned&sortField=sessionDate&pageSize=100')
    expect(filtered.items?.map((item) => item.id)).toEqual(returnedIds)
    expect(filtered.total).toBe(3)

    // --- The phone: "Sessions" starts with the next session; "All" shows 50, then "Show more" loads the rest ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.goto('/club/training/outlines')
    const cards = page.getByTestId('training-outline-card')
    // #1911: the view filter is a segmented control (radios), so the selected view never looks like the filled
    // "New outline" action
    const sessionsView = page.getByTestId('training-view-sessions')
    await expect(page.getByTestId('training-view-mine')).toHaveAttribute('aria-checked', 'true')
    await sessionsView.click()
    await expect(sessionsView).toHaveAttribute('role', 'radio')
    await expect(sessionsView).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByTestId('training-view-mine')).toHaveAttribute('aria-checked', 'false')
    const background = (testId: string) =>
      page.getByTestId(testId).evaluate((element) => getComputedStyle(element).backgroundColor)
    expect(await background('training-view-sessions')).not.toBe(await background('training-outline-new'))
    await expect(cards).toHaveCount(10)
    await expect(cards.first()).toHaveAttribute('href', `/club/training/outlines/${pages[0].id}`)
    await expect(cards.last()).toHaveAttribute('href', `/club/training/outlines/${pages[9].id}`)
    await expect(page.getByTestId('training-outlines-more')).toHaveCount(0)
    // "Returned" keeps only the returned copies, in session-date order, each tagged.
    await page.getByTestId('training-outlines-review-status').selectOption('returned')
    await expect(cards).toHaveCount(3)
    for (const [index, id] of returnedIds.entries()) {
      await expect(cards.nth(index)).toHaveAttribute('href', `/club/training/outlines/${id}`)
      await expect(cards.nth(index).getByTestId('training-review-status')).toHaveAttribute(
        'data-review-status',
        'returned',
      )
    }
    await page.getByTestId('training-outlines-review-status').selectOption('')
    await expect(cards).toHaveCount(10)

    await page.getByTestId('training-view-all').click()
    await expect(cards).toHaveCount(50)
    await expect(cards.first()).toHaveAttribute('href', `/club/training/outlines/${allIds[0]}`)
    await expect(page.getByTestId('training-outlines-count')).toBeVisible()
    const more = page.getByTestId('training-outlines-more')
    await expect(more).toHaveText(uiText('training.list.more', { exact: true }))
    await more.click()
    await expect(cards).toHaveCount(allIds.length)
    await expect(cards.last()).toHaveAttribute('href', `/club/training/outlines/${allIds[allIds.length - 1]}`)
    await expect(more).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
