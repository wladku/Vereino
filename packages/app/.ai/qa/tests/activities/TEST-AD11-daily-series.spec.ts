import { expect, test, type APIRequestContext } from '@playwright/test'
import { addDays, listOccurrences, postActivity, preview, scheduleFor } from '../_fixtures/activities'
import { calendarDate, createClub, uniqueSuffix } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { getGroup, signedInStaff, updateGroup } from '../_fixtures/groups'
import { publicGet, publish, putSectionPublic } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// TEST-AD11 (any-discipline spec phase 3, REQ-AD10, J-AD03, AC-AD07, DD-AD10; #1503): Dev Academy's five-day day camp
// for Orliki repeats every day (`FREQ=DAILY;UNTIL=…`). The preview lists five sessions and saving generates them, one
// per day. A daily rule 40 days long answers 422 `daily_too_long` (with `UNTIL` or `COUNT`), one without an end
// `recurrence_unsupported` naming `UNTIL`, one with weekdays `BYDAY`, one every second day `INTERVAL`; nothing is
// written. The public section page describes the camp as "every day, from … to …", and the series form offers
// "Every day", hides the weekdays and the "No end date" choice and previews five sessions.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type Coded = { code?: string; part?: string }
type DailySeries = { weekdays: string[]; daily?: { from: string; to: string }; startTime: string; endTime: string }

const compact = (date: string) => date.replaceAll('-', '')

async function sectionSeries(request: APIRequestContext, slug: string, groupId: string): Promise<DailySeries[]> {
  const result = await publicGet(request, `/api/club_core/public/${slug}/sections/akademia`)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  const groups =
    (result.body as { blocks: { schedule?: { groups: { groupId: string; series: DailySeries[] }[] } } }).blocks.schedule
      ?.groups ?? []
  return groups.find((group) => group.groupId === groupId)?.series ?? []
}

test('TEST-AD11 a five-day daily camp: five sessions, refusals of long, open, weekday and interval rules, every-day wording', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'test-ad11-daily')
  try {
    const admin = club.adminToken
    const { academy, pitch, zaki, orliki, coordinator } = await scheduleFor(request, club)
    const today = calendarDate()
    // A week ahead, well inside the generation horizon.
    const startsOn = addDays(today, 7)
    const lastDay = addDays(startsOn, 4)
    const camp = {
      groupId: orliki,
      name: 'Obóz dzienny Orlików',
      type: 'camp',
      placeId: pitch,
      recurrenceRule: `FREQ=DAILY;UNTIL=${compact(lastDay)}`,
      startsOn,
      startTime: '09:00',
      endTime: '15:00',
    }
    const days = [0, 1, 2, 3, 4].map((offset) => addDays(startsOn, offset))

    // Refusals: nothing is written.
    const refusals: [Record<string, unknown>, Coded][] = [
      [{ recurrenceRule: `FREQ=DAILY;UNTIL=${compact(addDays(startsOn, 39))}` }, { code: 'daily_too_long' }],
      [{ recurrenceRule: 'FREQ=DAILY;COUNT=40' }, { code: 'daily_too_long' }],
      [{ recurrenceRule: 'FREQ=DAILY' }, { code: 'recurrence_unsupported', part: 'UNTIL' }],
      [
        { recurrenceRule: `FREQ=DAILY;BYDAY=MO,TU;UNTIL=${compact(lastDay)}` },
        { code: 'recurrence_unsupported', part: 'BYDAY' },
      ],
      [
        { recurrenceRule: `FREQ=DAILY;INTERVAL=2;UNTIL=${compact(lastDay)}` },
        { code: 'recurrence_unsupported', part: 'INTERVAL' },
      ],
    ]
    for (const [change, expected] of refusals) {
      const refused = await postActivity(request, coordinator, { ...camp, ...change })
      expect(refused.status, JSON.stringify(refused.body)).toBe(422)
      expect(refused.body).toMatchObject(expected)
      const previewed = await preview(request, coordinator, { ...camp, ...change })
      expect(previewed.status, JSON.stringify(previewed.body)).toBe(422)
      expect(previewed.body).toMatchObject(expected)
    }
    expect((await listOccurrences(request, coordinator)).total).toBe(0)

    // The preview lists five sessions; saving generates them, one per day at 09:00–15:00.
    const previewed = await preview(request, coordinator, camp)
    expect(previewed.status, JSON.stringify(previewed.body)).toBe(200)
    expect(previewed.body?.items?.map((item) => item.date)).toEqual(days)
    const created = await postActivity(request, coordinator, camp)
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    expect(created.body?.sessionsCreated).toBe(5)
    const sessions = (await listOccurrences(request, coordinator, `&activityId=${String(created.body?.id)}`)).items
    expect(sessions.map((session) => session.occurrenceDate)).toEqual(days)
    // A 31-day camp is the longest daily series.
    const longest = await preview(request, coordinator, {
      ...camp,
      groupId: zaki,
      startTime: '16:00',
      endTime: '17:00',
      recurrenceRule: `FREQ=DAILY;UNTIL=${compact(addDays(startsOn, 30))}`,
    })
    expect(longest.status, JSON.stringify(longest.body)).toBe(200)
    expect(longest.body?.total).toBe(31)

    // The public section page: "every day, from … to …" with the camp's first and last day.
    const slug = `tad11-${uniqueSuffix()}`
    expect((await putSectionPublic(request, admin, academy, { isPublic: true, publicSlug: 'akademia' })).status).toBe(
      200,
    )
    const group = await getGroup(request, admin, orliki)
    const madePublic = await updateGroup(request, admin, { id: orliki, isPublic: true }, String(group.body?.updatedAt))
    expect(madePublic.status, JSON.stringify(madePublic.body)).toBe(200)
    await publish(request, admin, slug, ['description_schedule'], { shortName: 'Dev Academy' })
    const series = await sectionSeries(request, slug, orliki)
    expect(series).toEqual([
      {
        weekdays: ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'],
        daily: { from: startsOn, to: lastDay },
        startTime: '09:00',
        endTime: '15:00',
        place: 'Boisko A',
      },
    ])
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/p/${slug}/sections/akademia`)
    await expect(page.getByTestId(`public-group-${orliki}`).getByTestId('public-group-series')).toContainText(
      uiText('club_core.public.classes.everyDay'),
    )

    // The series form: "Every day" hides the weekdays, the interval and "No end date"; the preview lists five sessions.
    const planner = await signedInStaff(request, club, {
      firstName: 'Ewa',
      lastName: 'Planistka',
      role: 'coordinator',
      sectionId: academy,
    })
    await signInBrowser(page, request, club, planner.userId, planner.email)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(`/backend/activities/activities/create?groupId=${zaki}`)
    await page.waitForLoadState('networkidle')
    await page.locator('[data-crud-field-id="name"] input').fill('Obóz dzienny Żaków')
    await page.getByTestId('activities-place-select').click()
    await page.getByRole('option', { name: /Boisko A/ }).click()
    await page.locator('[data-crud-field-id="startsOn"] input').fill(startsOn)
    await page.locator('[data-crud-field-id="startTime"] input').fill('16:00')
    await page.locator('[data-crud-field-id="endTime"] input').fill('17:00')
    await page.getByTestId('activities-repeat-daily').click()
    await expect(page.getByTestId('activities-weekday-MO')).toHaveCount(0)
    await expect(page.getByTestId('activities-recurrence-interval')).toHaveCount(0)
    await expect(page.getByTestId('activities-recurrence-end-none')).toHaveCount(0)
    await page.getByTestId('activities-recurrence-until').fill(lastDay)
    await page.getByTestId('activities-preview-button').click()
    await expect(page.getByTestId('activities-preview-summary')).toHaveText(
      uiText('activities.preview.summary', { params: { count: 5, conflicts: 0 } }),
    )
    await expect(page.getByTestId('activities-preview-clear')).toBeVisible()
  } finally {
    await club.cleanup()
  }
})
