import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { CLUB_ZONE, addDays, weekdayOf } from '../_fixtures/activities'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { familyFor, weeklySeries, type Family } from '../_fixtures/attendance'
import { markSession, placeSession, setSeason } from '../_fixtures/attendance-stats'
import { birthDateTurning, calendarDate, call, createClub, createPerson, type Club } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { getAuthToken } from '../_fixtures/auth'
import { addMembership, createSeason } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// Attendance statistics spec (E51, D-068; `.ai/specs/implemented/2026-12-17-vereino-coach-attendance-statistics.md` phase 2,
// #1706): TEST-ST06 (the coordinator's and the administrator's list of groups), TEST-ST09 for the new routes
// (`GET overview`, `GET groups`: 403 without a report feature, 404 outside the reach) and the Start card part of
// TEST-ST05, in one club (the TEST-008 family).
//
// Żaki (academy) and the pool group (pool) each get a `groups` season that started 70 days ago. Żaki: Ala and Bartek,
// two settled trainings (T−6: Ala present, Bartek absent; T−4: Ala late, Bartek present) and one past training not
// settled (T−2). The pool group: Kuba present at T−5.
// API: the coach's Start card pools Żaki (3 of 4, 75 %) with the unsettled T−2; the instructor's pools the pool group;
// the academy's coordinator lists Żaki only (404 for the pool section); the administrator lists both by section, and
// one with the section filter; the guardian gets 403 from both routes.
// UI (375 px): the coach's Today shows the card inside the Attendance tile (still at most three tiles), the unsettled
// sheet opens the session's attendance list, and the card counts the session once it is settled; the coordinator
// opens "Attendance" from Today's shortcuts; the administrator filters by section; the guardian's Today has neither
// the card nor the link and no refused call; axe passes in light and dark; the Polish catalogue shows.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: CLUB_ZONE })

type Block = {
  from: string
  to: string
  counted: number
  attended: number
  excused: number
  ratePct: number | null
  excusedPct: number | null
}
type Overview = {
  groups: number
  thisMonth: Block
  season: Block
  unsettled: { total: number; items: { occurrenceId: string; groupId: string; groupName: string; startAt: string }[] }
}
type GroupList = {
  items: {
    groupId: string
    groupName: string
    sectionId: string
    sectionName: string
    thisMonth: Block
    season: Block
    unsettledCount: number
  }[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  sections: { id: string; name: string }[]
}

function readOverview(request: APIRequestContext, token: string) {
  return call<Overview>(request, 'GET', '/api/activities/attendance-stats/overview', token)
}

function readGroups(request: APIRequestContext, token: string, query = '') {
  return call<GroupList>(request, 'GET', `/api/activities/attendance-stats/groups${query}`, token)
}

function percent(part: number, whole: number): number | null {
  return whole === 0 ? null : Math.floor((200 * part + whole) / (2 * whole))
}

/** Counted sessions (offset from today, attended) inside this month. */
function thisMonthOf(today: string, entries: readonly { offset: number; attended: boolean }[]) {
  const inMonth = entries.filter((entry) => addDays(today, entry.offset).slice(0, 7) === today.slice(0, 7))
  const attended = inMonth.filter((entry) => entry.attended).length
  return { counted: inMonth.length, attended, ratePct: percent(attended, inMonth.length) }
}

async function participant(request: APIRequestContext, club: Club, groupId: string, firstName: string, from: string) {
  const personId = await createPerson(request, club.adminToken, {
    firstName,
    lastName: 'Frekwencja',
    birthDate: birthDateTurning(11),
  })
  await addMembership(request, club.adminToken, { groupId, personId, role: 'participant', validFrom: from })
  return personId
}

async function seriesSessions(
  request: APIRequestContext,
  club: Club,
  input: { groupId: string; placeId: string; name: string; weekdayOffset: number },
): Promise<string[]> {
  const { sessions } = await weeklySeries(request, club, club.adminToken, {
    groupId: input.groupId,
    placeId: input.placeId,
    name: input.name,
    type: 'training',
    weekday: weekdayOf(addDays(calendarDate(), input.weekdayOffset)),
    start: '17:00',
    end: '18:30',
  })
  expect(sessions.length, `${input.name} has enough sessions`).toBeGreaterThanOrEqual(4)
  return sessions.map((session) => session.id)
}

/** Every 403/404 of an API call and every console error the page shows. */
function watchProblems(page: Page): string[] {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text())
  })
  page.on('response', (response) => {
    if (response.url().includes('/api/') && [403, 404].includes(response.status())) {
      problems.push(`${String(response.status())} ${response.url()}`)
    }
  })
  return problems
}

test('TEST-ST06 the Start card and the staff list of groups: reach, numbers, the unsettled sheet and the phone pages', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-st06')
  try {
    expect((await updateClubSettings(request, club.adminToken, { defaultLocale: 'en' })).status).toBe(200)
    const family: Family = await familyFor(request, club)
    const admin = club.adminToken
    const T = calendarDate()
    const day = (offset: number) => addDays(T, offset)

    // --- Seasons, participants and sessions ---
    const season = await createSeason(request, admin, { name: 'Sezon ST06', startsOn: day(-70), endsOn: day(200) })
    await setSeason(family.zaki, season)
    await setSeason(family.poolGroup, season)
    const ala = await participant(request, club, family.zaki, 'Ala', day(-70))
    const bartek = await participant(request, club, family.zaki, 'Bartek', day(-70))
    const kuba = await participant(request, club, family.poolGroup, 'Kuba', day(-70))
    const [z1, z2, unsettled] = await seriesSessions(request, club, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening ST06',
      weekdayOffset: 1,
    })
    await placeSession(z1, day(-6), 'done')
    await markSession(club, z1, day(-6), [
      { personId: ala, actual: 'present' },
      { personId: bartek, actual: 'absent' },
    ])
    await placeSession(z2, day(-4), 'done')
    await markSession(club, z2, day(-4), [
      { personId: ala, actual: 'late' },
      { personId: bartek, actual: 'present' },
    ])
    await placeSession(unsettled, day(-2), 'planned')
    const [p1] = await seriesSessions(request, club, {
      groupId: family.poolGroup,
      placeId: family.poolPlace,
      name: 'Basen ST06',
      weekdayOffset: 2,
    })
    await placeSession(p1, day(-5), 'done')
    await markSession(club, p1, day(-5), [{ personId: kuba, actual: 'present' }])

    const zakiCounted = [
      { offset: -6, attended: true },
      { offset: -6, attended: false },
      { offset: -4, attended: true },
      { offset: -4, attended: true },
    ]
    const zakiMonth = thisMonthOf(T, zakiCounted)

    // --- The coach's Start card (REQ-ST04) ---
    const coachCard = await readOverview(request, family.coach.token)
    expect(coachCard.status, JSON.stringify(coachCard.body)).toBe(200)
    expect(coachCard.body?.groups).toBe(1)
    expect(coachCard.body?.season).toMatchObject({ from: day(-70), to: T, counted: 4, attended: 3, ratePct: 75 })
    expect(coachCard.body?.thisMonth).toMatchObject(zakiMonth)
    expect(coachCard.body?.unsettled.total).toBe(1)
    expect(coachCard.body?.unsettled.items).toEqual([
      expect.objectContaining({ occurrenceId: unsettled, groupId: family.zaki, groupName: 'Żaki' }),
    ])
    const instructorCard = await readOverview(request, family.instructor.token)
    expect(instructorCard.status, JSON.stringify(instructorCard.body)).toBe(200)
    expect(instructorCard.body).toMatchObject({ groups: 1, season: { counted: 1, attended: 1, ratePct: 100 } })
    expect(instructorCard.body?.unsettled.total).toBe(0)
    expect(JSON.stringify(instructorCard.body)).not.toContain(family.zaki)

    // --- TEST-ST06: the coordinator's and the administrator's list ---
    const coordinatorList = await readGroups(request, family.academyCoordinator.token)
    expect(coordinatorList.status, JSON.stringify(coordinatorList.body)).toBe(200)
    expect(coordinatorList.body?.items.map((row) => row.groupId)).toEqual([family.zaki])
    expect(coordinatorList.body?.items[0]).toMatchObject({
      groupName: 'Żaki',
      sectionId: family.academy,
      sectionName: 'Akademia piłkarska',
      season: { counted: 4, attended: 3, ratePct: 75 },
      unsettledCount: 1,
    })
    expect(coordinatorList.body).toMatchObject({ total: 1, page: 1, totalPages: 1 })
    expect(coordinatorList.body?.sections).toEqual([{ id: family.academy, name: 'Akademia piłkarska' }])
    const outside = await readGroups(request, family.academyCoordinator.token, `?sectionId=${family.pool}`)
    expect(outside.status, JSON.stringify(outside.body)).toBe(404)
    expect(JSON.stringify(outside.body)).not.toContain(family.poolGroup)

    const adminList = await readGroups(request, admin)
    expect(adminList.status, JSON.stringify(adminList.body)).toBe(200)
    expect(adminList.body?.items.map((row) => row.groupId)).toEqual([family.zaki, family.poolGroup])
    expect(adminList.body?.items[1]).toMatchObject({
      sectionName: 'Basen',
      season: { counted: 1, attended: 1, ratePct: 100 },
      unsettledCount: 0,
    })
    const filtered = await readGroups(request, admin, `?sectionId=${family.pool}`)
    expect(filtered.status, JSON.stringify(filtered.body)).toBe(200)
    expect(filtered.body?.items.map((row) => row.groupId)).toEqual([family.poolGroup])
    expect(filtered.body?.sections.map((section) => section.id)).toEqual([family.academy, family.pool])
    const paged = await readGroups(request, admin, '?pageSize=1&page=2')
    expect(paged.body).toMatchObject({ total: 2, page: 2, pageSize: 1, totalPages: 2 })
    expect(paged.body?.items.map((row) => row.groupId)).toEqual([family.poolGroup])
    expect((await readGroups(request, admin, '?sectionId=00000000-0000-4000-8000-000000000000')).status).toBe(404)

    // --- TEST-ST09 (phase 2 routes): 403 without a report feature, 404 outside the reach ---
    const coachList = await readGroups(request, family.coach.token)
    expect(coachList.body?.items.map((row) => row.groupId)).toEqual([family.zaki])
    expect((await readGroups(request, family.instructor.token, `?sectionId=${family.academy}`)).status).toBe(404)
    for (const refused of [
      await readOverview(request, family.guardian.token),
      await readGroups(request, family.guardian.token),
    ]) {
      expect(refused.status, JSON.stringify(refused.body)).toBe(403)
    }

    // --- TEST-ST05 (Start card): the coach on the phone ---
    const coachProblems = watchProblems(page)
    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/club')
    const card = page.getByTestId('club-today-attendance-tile').getByTestId('club-today-attendance-stats')
    await expect(card.getByRole('heading')).toHaveText(
      uiText('activities.attendanceStats.today.title', { exact: true }),
    )
    await expect(card.getByTestId('club-today-attendance-stats-season')).toContainText('75%')
    const tiles = await page
      .getByTestId('club-today-tiles')
      .locator(':scope > *')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid')))
    expect(tiles.length).toBeLessThanOrEqual(3)
    const settle = card.getByTestId('club-today-attendance-stats-unsettled')
    await expect(settle).toHaveText(uiText('activities.attendanceStats.today.unsettled', { params: { count: '1' } }))
    await expectNoPageOverflow(page)
    const todayViolations = await scanInColorSchemes(page, testInfo, '/club (Start card)', async () => {
      await expect(card).toBeVisible()
    })
    expect(todayViolations).toEqual({})

    await settle.click()
    const sheet = page.getByTestId('attendance-stats-unsettled-sheet')
    await expect(sheet.getByRole('heading')).toHaveText(
      uiText('activities.attendanceStats.sheet.title', { exact: true }),
    )
    const item = sheet.getByTestId('attendance-stats-unsettled-sheet-item')
    await expect(item).toHaveCount(1)
    await expect(item).toContainText('Żaki')
    await item.click()
    await expect(page).toHaveURL(new RegExp(`/club/occurrences/${unsettled}/attendance$`))

    // Settled: the card counts it at the next read (nothing is cached) and the unsettled button goes.
    await withClient((client) =>
      client.query(`update activities_occurrences set status = 'done' where id = $1`, [unsettled]),
    )
    await markSession(club, unsettled, day(-2), [
      { personId: ala, actual: 'present' },
      { personId: bartek, actual: 'present' },
    ])
    await page.goto('/club')
    await expect(card.getByTestId('club-today-attendance-stats-season')).toContainText('83%')
    await expect(card.getByTestId('club-today-attendance-stats-unsettled')).toHaveCount(0)
    await card.getByTestId('club-today-attendance-stats-groups').click()
    await expect(page).toHaveURL(/\/club\/attendance$/)
    await expect(page.getByTestId('attendance-groups-row')).toHaveCount(1)
    await expect(page.getByTestId('attendance-groups-row')).toContainText('Żaki')
    expect(coachProblems).toEqual([])

    // --- TEST-ST06 (UI): the coordinator opens "Attendance" from Today's shortcuts ---
    await switchBrowserUser(page, request, club, family.academyCoordinator.userId, family.academyCoordinator.email)
    await page.goto('/club')
    const link = page.getByTestId('club-tile-attendance-stats')
    await expect(link).toContainText(uiText('activities.attendanceStats.link.title'))
    await link.click()
    await expect(page).toHaveURL(/\/club\/attendance$/)
    const rows = page.getByTestId('attendance-groups-row')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toHaveAttribute('data-group-id', family.zaki)
    await expect(page.getByTestId('attendance-groups-section')).toHaveCount(0)
    await rows.first().getByRole('link').click()
    await expect(page).toHaveURL(new RegExp(`/club/attendance/groups/${family.zaki}$`))

    // --- The administrator: both sections and the section filter ---
    const adminPassword = await switchBrowserUser(page, request, club, club.adminUserId, club.tenant.email)
    // Signing in ended the administrator's API tokens (lesson `sign-in-browser-ends-the-api-token`).
    const freshAdmin = await getAuthToken(request, club.tenant.email, adminPassword)
    await page.goto('/club/attendance')
    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0)).toHaveAttribute('data-group-id', family.zaki)
    await expect(rows.nth(0).getByTestId('attendance-groups-row-season')).toContainText('83%')
    await expect(rows.nth(1)).toHaveAttribute('data-group-id', family.poolGroup)
    await expectNoPageOverflow(page)
    const listViolations = await scanInColorSchemes(page, testInfo, '/club/attendance', async () => {
      await expect(page.getByTestId('attendance-groups-list')).toBeVisible()
    })
    expect(listViolations).toEqual({})
    await page.getByLabel(uiText('activities.attendanceStats.list.section', { exact: true })).selectOption(family.pool)
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toHaveAttribute('data-group-id', family.poolGroup)
    expect((await updateClubSettings(request, freshAdmin, { defaultLocale: 'pl' })).status).toBe(200)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(uiTextIn('pl', 'activities.attendanceStats.title'))
    expect((await updateClubSettings(request, freshAdmin, { defaultLocale: 'en' })).status).toBe(200)

    // --- The guardian: no card, no link, no refused call on Today ---
    await switchBrowserUser(page, request, club, family.guardian.userId, family.guardian.email)
    const guardianProblems = watchProblems(page)
    await page.goto('/club')
    await expect(page.getByTestId('club-today-attendance-tile')).toBeVisible()
    await page.waitForLoadState('networkidle')
    await expect(page.getByTestId('club-today-attendance-stats')).toHaveCount(0)
    await expect(page.getByTestId('club-tile-attendance-stats')).toHaveCount(0)
    expect(guardianProblems).toEqual([])
  } finally {
    await club.cleanup()
  }
})
