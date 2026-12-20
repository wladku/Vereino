import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { CLUB_ZONE, addDays, weekdayOf } from '../_fixtures/activities'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { familyFor, oneOff, weeklySeries, type Family } from '../_fixtures/attendance'
import { birthDateTurning, calendarDate, call, createClub, createPerson, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup, createSeason } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// Attendance statistics spec (E51, D-068; `.ai/specs/implemented/2026-12-17-vereino-coach-attendance-statistics.md` phase 1,
// #1687): TEST-ST02, TEST-ST03, TEST-ST04 and TEST-ST09 through `GET /api/activities/attendance-stats/groups/{id}`, and
// the group-view part of TEST-ST05 on the phone, in one club (the TEST-008 family).
//
// Żaki gets a `groups` season that started 70 days ago and six participants of its own (T = today, club zone):
// - Ala present at every settled training except one she has no mark at (not counted), Bartek late at all five
//   (late counts as present), Celina 2 of 5 with two absences excused ahead (fading; excused share shown),
//   Darek joined 16 days ago and missed both trainings since (2 sessions: never fading), Ewa left 19 days ago (not
//   listed, her two sessions inside the window still count for the group), Franek left and came back (only the
//   sessions inside his two periods count), and a guest with a mark who is no participant (never counted).
// - Five settled trainings (T−25, −20, −15, −10, −5), a cancelled one (T−8) and a settled match (T−12) with marks
//   that never count, one past training not settled (T−3) and the future rest of the series.
// Orliki has a season that started 10 days ago: its unsettled training from before the season is not shown. Skrzaty's
// season starts in 20 days and the pool group has none: both fall back to 1 September – 31 August.
// Access: the coach of Żaki and the academy's coordinator read it; the pool group's instructor and the pool's
// coordinator get the 404 of an unknown group, the guardian (no report feature) 403, a random id 404.
// UI (375 px): the coach opens Żaki → Attendance, sees the tiles, the unsettled count, the participants sorted from
// the lowest with Celina's fading badge, switches the period, expands Celina; settling T−3 updates the numbers at once;
// axe passes in light and dark; the Polish catalogue shows after the club's language changes.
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
type Child = {
  personId: string
  displayName: string
  thisMonth: Block
  lastMonth: Block
  season: Block
  last4Weeks: Block
  fading: boolean
  missedThisMonth: { occurrenceId: string; startAt: string; excused: boolean }[]
}
type GroupView = {
  group: { id: string; name: string; sectionId: string; season: { from: string; to: string; source: string } }
  thisMonth: Block
  lastMonth: Block
  season: Block
  unsettled: { total: number; items: { occurrenceId: string; groupId: string; groupName: string; startAt: string }[] }
  children: Child[]
}

function readStats(request: APIRequestContext, token: string, groupId: string) {
  return call<GroupView>(request, 'GET', `/api/activities/attendance-stats/groups/${groupId}`, token)
}

function percent(part: number, whole: number): number | null {
  return whole === 0 ? null : Math.floor((200 * part + whole) / (2 * whole))
}

function monthOf(date: string, offset = 0): { from: string; to: string } {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7)) - 1 + offset
  const first = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10)
  const last = new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10)
  return { from: first, to: last }
}

function defaultSeasonFrom(today: string): string {
  const year = Number(today.slice(0, 4))
  return today.slice(5, 7) >= '09' ? `${String(year)}-09-01` : `${String(year - 1)}-09-01`
}

type Counted = { person: string; offset: number; attended: boolean; excused: boolean }

function tallyOf(entries: readonly Counted[], today: string, range: { from: string; to: string }) {
  const inRange = entries.filter((entry) => {
    const date = addDays(today, entry.offset)
    return date >= range.from && date <= range.to
  })
  const counted = inRange.length
  const attended = inRange.filter((entry) => entry.attended).length
  const excused = inRange.filter((entry) => entry.excused).length
  return { counted, attended, excused, ratePct: percent(attended, counted), excusedPct: percent(excused, counted) }
}

async function placeSession(id: string, date: string, status: 'planned' | 'done' | 'cancelled') {
  await withClient((client) =>
    client.query(
      `update activities_occurrences
          set start_at = (($1::date + '17:00'::time) at time zone 'Europe/Warsaw'),
              end_at = (($1::date + '18:30'::time) at time zone 'Europe/Warsaw'),
              status = $2
        where id = $3`,
      [date, status, id],
    ),
  )
}

type Mark = { personId: string; actual: 'present' | 'late' | 'absent'; excused?: boolean }

async function markSession(club: Club, occurrenceId: string, date: string, marks: readonly Mark[]) {
  await withClient(async (client) => {
    for (const mark of marks) {
      await client.query(
        `insert into activities_attendances (id, tenant_id, organization_id, occurrence_id, person_id, declared,
           declaration_status, declared_at, source, actual, marked_by_person_id, marked_as_role, created_at, updated_at)
         values (gen_random_uuid(), $1, $2, $3, $4, $5, 'final', $6, 'staff', $7, $8, 'coach', now(), now())`,
        [
          club.tenant.tenantId,
          club.tenant.organizationId,
          occurrenceId,
          mark.personId,
          mark.excused ? 'no' : 'unknown',
          // An excused absence: a final "no" declared the day before the session.
          mark.excused ? `${addDays(date, -1)}T12:00:00Z` : null,
          mark.actual,
          club.adminPersonId,
        ],
      )
    }
  })
}

async function setSeason(groupId: string, seasonId: string) {
  await withClient((client) =>
    client.query(`update groups_groups set season_id = $1 where id = $2`, [seasonId, groupId]),
  )
}

async function participant(request: APIRequestContext, club: Club, groupId: string, firstName: string) {
  const personId = await createPerson(request, club.adminToken, {
    firstName,
    lastName: 'Statystyka',
    birthDate: birthDateTurning(11),
  })
  return { personId, firstName, groupId }
}

async function seriesSessions(
  request: APIRequestContext,
  club: Club,
  family: Family,
  groupId: string,
  name: string,
  weekdayOffset: number,
): Promise<string[]> {
  const { sessions } = await weeklySeries(request, club, club.adminToken, {
    groupId,
    placeId: family.pitch,
    name,
    type: 'training',
    weekday: weekdayOf(addDays(calendarDate(), weekdayOffset)),
    start: '17:00',
    end: '18:30',
  })
  expect(sessions.length, `${name} has enough sessions`).toBeGreaterThanOrEqual(10)
  return sessions.map((session) => session.id)
}

async function openGroupView(page: Page, groupId: string) {
  await page.goto(`/club/groups/${groupId}`)
  const link = page.getByTestId('club-group-attendance')
  await expect(link).toHaveText(uiText('activities.attendanceStats.groupLink', { exact: true }))
  await link.click()
  await expect(page).toHaveURL(new RegExp(`/club/attendance/groups/${groupId}$`))
}

test('TEST-ST02 a group’s attendance: counting rules, membership windows, seasons, access and the phone view', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-st02')
  try {
    expect((await updateClubSettings(request, club.adminToken, { defaultLocale: 'en' })).status).toBe(200)
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const T = calendarDate()
    const day = (offset: number) => addDays(T, offset)

    // --- Żaki: its season, its own participants and the sessions ---
    const zakiSeason = await createSeason(request, admin, { name: 'Sezon ST02', startsOn: day(-70), endsOn: day(200) })
    await setSeason(family.zaki, zakiSeason)
    const [ala, bartek, celina, darek, ewa, franek, guest] = await Promise.all(
      ['Ala', 'Bartek', 'Celina', 'Darek', 'Ewa', 'Franek', 'Gosia'].map((name) =>
        participant(request, club, family.zaki, name),
      ),
    )
    for (const person of [ala, bartek, celina]) {
      await addMembership(request, admin, {
        groupId: family.zaki,
        personId: person.personId,
        role: 'participant',
        validFrom: day(-70),
      })
    }
    await addMembership(request, admin, {
      groupId: family.zaki,
      personId: darek.personId,
      role: 'participant',
      validFrom: day(-16),
    })
    await addMembership(request, admin, {
      groupId: family.zaki,
      personId: ewa.personId,
      role: 'participant',
      validFrom: day(-70),
      validTo: day(-19),
    })
    await addMembership(request, admin, {
      groupId: family.zaki,
      personId: franek.personId,
      role: 'participant',
      validFrom: day(-70),
      validTo: day(-22),
    })
    await addMembership(request, admin, {
      groupId: family.zaki,
      personId: franek.personId,
      role: 'participant',
      validFrom: day(-17),
    })

    const zakiSessions = await seriesSessions(request, club, family, family.zaki, 'Trening ST02', 1)
    const [d1, d2, d3, d4, d5, cancelled, unsettled] = zakiSessions
    const settled: [string, number, Mark[]][] = [
      [
        d1,
        -25,
        [
          { personId: ala.personId, actual: 'present' },
          { personId: bartek.personId, actual: 'late' },
          { personId: celina.personId, actual: 'present' },
          { personId: ewa.personId, actual: 'present' },
          { personId: franek.personId, actual: 'present' },
          { personId: guest.personId, actual: 'present' },
        ],
      ],
      [
        d2,
        -20,
        [
          { personId: ala.personId, actual: 'present' },
          { personId: bartek.personId, actual: 'late' },
          { personId: celina.personId, actual: 'absent', excused: true },
          { personId: ewa.personId, actual: 'absent' },
          { personId: franek.personId, actual: 'present' },
        ],
      ],
      [
        d3,
        -15,
        [
          // Ala has no mark: the session does not count for her.
          { personId: bartek.personId, actual: 'late' },
          { personId: celina.personId, actual: 'absent' },
          { personId: darek.personId, actual: 'absent' },
          { personId: ewa.personId, actual: 'present' },
          { personId: franek.personId, actual: 'present' },
        ],
      ],
      [
        d4,
        -10,
        [
          { personId: ala.personId, actual: 'present' },
          { personId: bartek.personId, actual: 'late' },
          { personId: celina.personId, actual: 'absent', excused: true },
          { personId: darek.personId, actual: 'absent' },
          { personId: franek.personId, actual: 'absent' },
        ],
      ],
      [
        d5,
        -5,
        [
          { personId: ala.personId, actual: 'present' },
          { personId: bartek.personId, actual: 'late' },
          { personId: celina.personId, actual: 'present' },
          { personId: franek.personId, actual: 'present' },
        ],
      ],
    ]
    for (const [id, offset, marks] of settled) {
      await placeSession(id, day(offset), 'done')
      await markSession(club, id, day(offset), marks)
    }
    await placeSession(cancelled, day(-8), 'cancelled')
    await markSession(club, cancelled, day(-8), [{ personId: ala.personId, actual: 'absent' }])
    await placeSession(unsettled, day(-3), 'planned')
    const match = await oneOff(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Mecz ST02',
      type: 'match',
      weekday: weekdayOf(addDays(T, 4)),
      fromDaysAhead: 4,
      start: '10:00',
      end: '11:30',
    })
    await placeSession(match.session.id, day(-12), 'done')
    await markSession(club, match.session.id, day(-12), [
      { personId: ala.personId, actual: 'absent' },
      { personId: celina.personId, actual: 'absent' },
    ])

    // What counts, by construction.
    const counted: Counted[] = [
      ...[-25, -20, -10, -5].map((offset) => ({ person: ala.personId, offset, attended: true, excused: false })),
      ...[-25, -20, -15, -10, -5].map((offset) => ({
        person: bartek.personId,
        offset,
        attended: true,
        excused: false,
      })),
      { person: celina.personId, offset: -25, attended: true, excused: false },
      { person: celina.personId, offset: -20, attended: false, excused: true },
      { person: celina.personId, offset: -15, attended: false, excused: false },
      { person: celina.personId, offset: -10, attended: false, excused: true },
      { person: celina.personId, offset: -5, attended: true, excused: false },
      { person: darek.personId, offset: -15, attended: false, excused: false },
      { person: darek.personId, offset: -10, attended: false, excused: false },
      { person: ewa.personId, offset: -25, attended: true, excused: false },
      { person: ewa.personId, offset: -20, attended: false, excused: false },
      { person: franek.personId, offset: -25, attended: true, excused: false },
      { person: franek.personId, offset: -15, attended: true, excused: false },
      { person: franek.personId, offset: -10, attended: false, excused: false },
      { person: franek.personId, offset: -5, attended: true, excused: false },
    ]
    const ranges = {
      thisMonth: { from: monthOf(T).from, to: T },
      lastMonth: monthOf(T, -1),
      season: { from: day(-70), to: T },
    }

    // --- TEST-ST02 / TEST-ST03: the coach reads Żaki ---
    const coachRead = await readStats(request, family.coach.token, family.zaki)
    expect(coachRead.status, JSON.stringify(coachRead.body)).toBe(200)
    const view = coachRead.body as GroupView
    expect(view.group).toEqual({
      id: family.zaki,
      name: 'Żaki',
      sectionId: family.academy,
      season: { from: day(-70), to: day(200), source: 'season' },
    })
    expect(view.season).toEqual({ ...ranges.season, counted: 22, attended: 15, excused: 2, ratePct: 68, excusedPct: 9 })
    for (const period of ['thisMonth', 'lastMonth'] as const) {
      expect(view[period], period).toEqual({ ...ranges[period], ...tallyOf(counted, T, ranges[period]) })
    }
    expect(view.unsettled.total).toBe(1)
    expect(view.unsettled.items).toEqual([
      expect.objectContaining({ occurrenceId: unsettled, groupId: family.zaki, groupName: 'Żaki' }),
    ])

    // Listed: the participants open today, from the lowest season rate; no rate last, by name. Ewa left.
    expect(view.children.map((child) => child.personId)).toEqual([
      darek.personId,
      celina.personId,
      franek.personId,
      ala.personId,
      bartek.personId,
      family.younger.personId,
      family.elder.personId,
      family.other.child.personId,
    ])
    const child = (personId: string) => view.children.find((item) => item.personId === personId) as Child
    for (const person of [ala, bartek, celina, darek, franek]) {
      const mine = counted.filter((entry) => entry.person === person.personId)
      expect(child(person.personId).season, person.firstName).toEqual({
        ...ranges.season,
        ...tallyOf(mine, T, ranges.season),
      })
      expect(child(person.personId).displayName).toBe(`${person.firstName} Statystyka`)
    }
    expect(child(celina.personId)).toMatchObject({
      fading: true,
      last4Weeks: { from: day(-27), to: T, counted: 5, attended: 2, excused: 2, ratePct: 40, excusedPct: 40 },
    })
    const celinaMissed = counted
      .filter((entry) => entry.person === celina.personId && !entry.attended)
      .filter((entry) => day(entry.offset) >= ranges.thisMonth.from)
    expect(child(celina.personId).missedThisMonth.map((missed) => missed.excused)).toEqual(
      celinaMissed.map((entry) => entry.excused),
    )
    expect(child(darek.personId)).toMatchObject({ fading: false, last4Weeks: { counted: 2, attended: 0 } })
    expect(child(ala.personId).fading).toBe(false)
    expect(child(franek.personId).last4Weeks).toMatchObject({ counted: 4, attended: 3 })
    expect(child(family.younger.personId).season).toMatchObject({ counted: 0, ratePct: null, excusedPct: null })
    expect(JSON.stringify(view)).not.toContain(guest.personId)
    expect(JSON.stringify(view)).not.toContain(ewa.personId)

    // --- TEST-ST04: seasons ---
    const orliki = await createGroup(request, admin, { sectionId: family.academy, name: 'Orliki', kind: 'team' })
    await addMembership(request, admin, {
      groupId: orliki,
      personId: family.coach.personId,
      role: 'coach',
      validFrom: day(-30),
    })
    await setSeason(
      orliki,
      await createSeason(request, admin, { name: 'Sezon Orlików', startsOn: day(-10), endsOn: day(300) }),
    )
    const [beforeSeason, inSeason] = await seriesSessions(request, club, family, orliki, 'Trening Orlików', 2)
    await placeSession(beforeSeason, day(-20), 'planned')
    await placeSession(inSeason, day(-5), 'planned')
    const skrzaty = await createGroup(request, admin, { sectionId: family.academy, name: 'Skrzaty', kind: 'team' })
    await setSeason(
      skrzaty,
      await createSeason(request, admin, { name: 'Sezon Skrzatów', startsOn: day(20), endsOn: day(300) }),
    )

    const orlikiView = (await readStats(request, admin, orliki)).body as GroupView
    expect(orlikiView.group.season).toEqual({ from: day(-10), to: day(300), source: 'season' })
    expect(orlikiView.unsettled.total).toBe(1)
    expect(orlikiView.unsettled.items[0]?.occurrenceId).toBe(inSeason)
    const defaultFrom = defaultSeasonFrom(T)
    const defaultTo = `${String(Number(defaultFrom.slice(0, 4)) + 1)}-08-31`
    for (const groupId of [skrzaty, family.poolGroup]) {
      const read = await readStats(request, admin, groupId)
      expect(read.status, JSON.stringify(read.body)).toBe(200)
      expect(read.body?.group.season).toEqual({ from: defaultFrom, to: defaultTo, source: 'default' })
      expect(read.body?.season).toMatchObject({ from: defaultFrom, to: T, counted: 0, ratePct: null })
    }

    // --- TEST-ST09: who may read ---
    expect((await readStats(request, family.academyCoordinator.token, family.zaki)).status).toBe(200)
    for (const token of [family.instructor.token, family.poolCoordinator.token]) {
      const refused = await readStats(request, token, family.zaki)
      expect(refused.status, JSON.stringify(refused.body)).toBe(404)
      expect(JSON.stringify(refused.body)).not.toContain(celina.personId)
    }
    expect((await readStats(request, family.instructor.token, family.poolGroup)).status).toBe(200)
    const guardian = await readStats(request, family.guardian.token, family.zaki)
    expect(guardian.status, JSON.stringify(guardian.body)).toBe(403)
    expect((await readStats(request, admin, '00000000-0000-4000-8000-000000000000')).status).toBe(404)

    // --- TEST-ST05 (group view): the coach on the phone ---
    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('response', (response) => {
      if (response.url().includes('/api/') && [403, 404].includes(response.status())) {
        errors.push(`${String(response.status())} ${response.url()}`)
      }
    })
    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await openGroupView(page, family.zaki)
    await expect(page.getByTestId('attendance-stats-title')).toHaveText(
      uiTextIn('en', 'activities.attendanceStats.titleWithGroup').replace('{group}', 'Żaki'),
    )
    await expect(page.getByTestId('attendance-stats-season')).toContainText('68%')
    await expect(page.getByTestId('attendance-stats-season')).toContainText(
      uiTextIn('en', 'activities.attendanceStats.excusedShare').replace('{value}', '9%'),
    )
    await expect(page.getByTestId('attendance-stats-unsettled')).toHaveText(
      uiText('activities.attendanceStats.unsettled', { params: { count: '1' } }),
    )
    const rows = page.getByTestId('attendance-stats-child')
    await expect(rows).toHaveCount(8)
    await expect(rows.nth(0)).toContainText('Darek Statystyka')
    await expect(rows.nth(1)).toContainText('Celina Statystyka')
    await expect(rows.nth(1).getByTestId('attendance-stats-fading')).toHaveText(
      uiText('activities.attendanceStats.fading', { params: { attended: '2', counted: '5' } }),
    )
    await expect(page.getByTestId('attendance-stats-fading')).toHaveCount(1)

    // The period switch is a radio group; the list keeps every participant.
    const thisMonth = page.getByRole('radio', { name: uiText('activities.attendanceStats.periods.thisMonth') })
    await thisMonth.click()
    await expect(thisMonth).toHaveAttribute('aria-checked', 'true')
    await thisMonth.press('ArrowRight')
    await expect(
      page.getByRole('radio', { name: uiText('activities.attendanceStats.periods.lastMonth') }),
    ).toBeFocused()
    await page.getByRole('radio', { name: uiText('activities.attendanceStats.periods.season') }).click()
    await expect(rows).toHaveCount(8)

    // Expanding Celina shows her three periods and the sessions she missed this month.
    const celinaRow = rows.nth(1)
    await celinaRow.getByRole('button').click()
    await expect(celinaRow.getByRole('button')).toHaveAttribute('aria-expanded', 'true')
    await expect(celinaRow.getByTestId('attendance-stats-child-details')).toContainText(
      uiText('activities.attendanceStats.missedThisMonth', { params: { count: String(celinaMissed.length) } }),
    )

    await expectNoPageOverflow(page)
    const violations = await scanInColorSchemes(page, testInfo, '/club/attendance/groups', async () => {
      await expect(page.getByTestId('attendance-stats-children')).toBeVisible()
    })
    expect(violations).toEqual({})

    // Settling the past training counts it at once (nothing is cached): Ala was there.
    await withClient((client) =>
      client.query(`update activities_occurrences set status = 'done' where id = $1`, [unsettled]),
    )
    await markSession(club, unsettled, day(-3), [{ personId: ala.personId, actual: 'present' }])
    await page.reload()
    await expect(page.getByTestId('attendance-stats-season')).toContainText('70%')
    await expect(page.getByTestId('attendance-stats-unsettled')).toHaveCount(0)

    // The club's language: the Polish catalogue.
    expect((await updateClubSettings(request, admin, { defaultLocale: 'pl' })).status).toBe(200)
    await page.reload()
    await expect(page.getByTestId('attendance-stats-title')).toHaveText(
      uiTextIn('pl', 'activities.attendanceStats.titleWithGroup').replace('{group}', 'Żaki'),
    )
    await expect(
      page.getByRole('heading', { name: uiTextIn('pl', 'activities.attendanceStats.children.title') }),
    ).toBeVisible()

    expect(errors).toEqual([])

    // A group outside the coach's reach shows the not-found state (its 404 is the expected answer), not data.
    await page.goto(`/club/attendance/groups/${family.poolGroup}`)
    await expect(page.getByTestId('attendance-stats-not-found')).toBeVisible()
    await expect(page.getByTestId('attendance-stats-children')).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
