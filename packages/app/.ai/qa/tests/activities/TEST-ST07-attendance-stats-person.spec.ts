import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { CLUB_ZONE, addDays, weekdayOf } from '../_fixtures/activities'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { familyFor, memberAccount, oneOff, weeklySeries, type Family } from '../_fixtures/attendance'
import { birthDateTurning, calendarDate, call, createClub, createPerson, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { addMembership } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { createGuardianship } from '../_fixtures/people'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// Attendance statistics spec (E51, D-068; `.ai/specs/implemented/2026-12-17-vereino-coach-attendance-statistics.md` phase 3,
// #1707): TEST-ST07 and the person route's part of TEST-ST09 through `GET /api/activities/attendance-stats/persons/{id}`,
// and the guardian's ward card and the member's own card on the phone, in one club (the TEST-008 family).
//
// Hania (14, no account) is in Żaki and in the pool group; her guardians are Anna (the family's guardian) and Ewa, a
// second guardian added here. Kuba (16, own account) is in Żaki; Zofia, an adult member with an account, is in the
// pool group. The other family's guardian Piotr and his child Staś are in Żaki too.
// - Żaki: three settled trainings (T−20, T−10, T−5): Hania present, absent excused ahead, late; Kuba present, absent,
//   absent; Staś present at each. A settled match (T−12) with Hania absent never counts.
// - The pool group: one settled training (T−8): Hania absent, Zofia present.
// Access: both guardians read Hania and get the same answer; Kuba and Zofia read themselves; Piotr, the
// administrator (no grant for Hania), the pool instructor (no grant) and anyone with a random id get no data.
// The answer never holds a fading flag, the last-four-weeks block, group numbers or another person.
// UI (375 px): Anna's ward page shows Hania's card with both groups; Kuba's and Zofia's profiles show their own card;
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
type PersonGroup = {
  groupId: string
  groupName: string
  sectionId: string
  thisMonth: Block
  lastMonth: Block
  season: Block
  missedThisMonth: { occurrenceId: string; startAt: string; excused: boolean }[]
}
type PersonView = { person: { id: string }; groups: PersonGroup[] }

const GROUP_KEYS = ['groupId', 'groupName', 'lastMonth', 'missedThisMonth', 'season', 'sectionId', 'thisMonth']

function readPerson(request: APIRequestContext, token: string, personId: string) {
  return call<PersonView>(request, 'GET', `/api/activities/attendance-stats/persons/${personId}`, token)
}

function percent(part: number, whole: number): number | null {
  return whole === 0 ? null : Math.floor((200 * part + whole) / (2 * whole))
}

function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`
}

type Counted = { offset: number; attended: boolean; excused: boolean }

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

async function placeSession(id: string, date: string, status: 'planned' | 'done') {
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

async function seriesSessions(
  request: APIRequestContext,
  club: Club,
  groupId: string,
  placeId: string,
  name: string,
): Promise<string[]> {
  const { sessions } = await weeklySeries(request, club, club.adminToken, {
    groupId,
    placeId,
    name,
    type: 'training',
    weekday: weekdayOf(addDays(calendarDate(), 1)),
    start: '17:00',
    end: '18:30',
  })
  expect(sessions.length, `${name} has enough sessions`).toBeGreaterThanOrEqual(4)
  return sessions.map((session) => session.id)
}

async function expectCard(page: Page, testId: string, groupNames: readonly string[]) {
  const card = page.getByTestId(testId)
  await expect(
    card.getByRole('heading', { name: uiText('activities.attendanceStats.title', { exact: true }) }),
  ).toBeVisible()
  const groups = card.getByTestId('attendance-person-group')
  await expect(groups).toHaveCount(groupNames.length)
  for (const [index, name] of groupNames.entries()) {
    await expect(groups.nth(index).getByRole('heading', { level: 3 })).toHaveText(name)
  }
  await expect(card.getByTestId('attendance-stats-fading')).toHaveCount(0)
  return card
}

test('TEST-ST07 a person’s own attendance: guardians, own account, adult member, access and the phone cards', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-st07')
  try {
    expect((await updateClubSettings(request, club.adminToken, { defaultLocale: 'en' })).status).toBe(200)
    const family: Family = await familyFor(request, club)
    const admin = club.adminToken
    const T = calendarDate()
    const day = (offset: number) => addDays(T, offset)
    const since = day(-30)

    // A second guardian of Hania and an adult member in the pool group, both with accounts.
    const ewaId = await createPerson(request, admin, {
      firstName: 'Ewa',
      lastName: 'Kowalska',
      birthDate: birthDateTurning(38),
    })
    await createGuardianship(request, admin, {
      guardianPersonId: ewaId,
      wardPersonId: family.younger.personId,
      isPrimaryPayer: false,
      consents: { regulations: true },
      validFrom: since,
    })
    const ewa = await memberAccount(request, club, ewaId, 'ewa')
    const zofiaId = await createPerson(request, admin, {
      firstName: 'Zofia',
      lastName: 'Dorosła',
      birthDate: birthDateTurning(35),
    })
    await addMembership(request, admin, {
      groupId: family.poolGroup,
      personId: zofiaId,
      role: 'participant',
      validFrom: since,
    })
    const zofia = await memberAccount(request, club, zofiaId, 'zofia')

    // --- The sessions ---
    const hania = family.younger.personId
    const kuba = family.elder.personId
    const stas = family.other.child.personId
    const [z1, z2, z3] = await seriesSessions(request, club, family.zaki, family.pitch, 'Trening ST07')
    const zaki: [string, number, Mark[]][] = [
      [
        z1,
        -20,
        [
          { personId: hania, actual: 'present' },
          { personId: kuba, actual: 'present' },
          { personId: stas, actual: 'present' },
        ],
      ],
      [
        z2,
        -10,
        [
          { personId: hania, actual: 'absent', excused: true },
          { personId: kuba, actual: 'absent' },
          { personId: stas, actual: 'present' },
        ],
      ],
      [
        z3,
        -5,
        [
          { personId: hania, actual: 'late' },
          { personId: kuba, actual: 'absent' },
          { personId: stas, actual: 'present' },
        ],
      ],
    ]
    for (const [id, offset, marks] of zaki) {
      await placeSession(id, day(offset), 'done')
      await markSession(club, id, day(offset), marks)
    }
    const [p1] = await seriesSessions(request, club, family.poolGroup, family.poolPlace, 'Pływanie ST07')
    await placeSession(p1, day(-8), 'done')
    await markSession(club, p1, day(-8), [
      { personId: hania, actual: 'absent' },
      { personId: zofiaId, actual: 'present' },
    ])
    const match = await oneOff(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Mecz ST07',
      type: 'match',
      weekday: weekdayOf(addDays(T, 4)),
      fromDaysAhead: 4,
      start: '10:00',
      end: '11:30',
    })
    await placeSession(match.session.id, day(-12), 'done')
    await markSession(club, match.session.id, day(-12), [{ personId: hania, actual: 'absent' }])

    const thisMonth = { from: monthStart(T), to: T }
    const lastMonth = {
      from: monthStart(addDays(monthStart(T), -1)),
      to: addDays(monthStart(T), -1),
    }
    const haniaZaki: Counted[] = [
      { offset: -20, attended: true, excused: false },
      { offset: -10, attended: false, excused: true },
      { offset: -5, attended: true, excused: false },
    ]
    const haniaPool: Counted[] = [{ offset: -8, attended: false, excused: false }]

    // --- TEST-ST07: both guardians read Hania and get the same answer ---
    const annaRead = await readPerson(request, family.guardian.token, hania)
    expect(annaRead.status, JSON.stringify(annaRead.body)).toBe(200)
    const view = annaRead.body as PersonView
    expect(Object.keys(view).sort()).toEqual(['groups', 'person'])
    expect(view.person).toEqual({ id: hania })
    // By name: "Basen — początkujący" before "Żaki".
    expect(view.groups.map((group) => group.groupId)).toEqual([family.poolGroup, family.zaki])
    for (const group of view.groups) expect(Object.keys(group).sort()).toEqual(GROUP_KEYS)
    const [pool, zakiGroup] = view.groups
    expect(zakiGroup).toMatchObject({ groupName: 'Żaki', sectionId: family.academy })
    expect(zakiGroup.season).toMatchObject({ to: T, ...tallyOf(haniaZaki, T, { from: day(-30), to: T }) })
    expect(zakiGroup.season).toMatchObject({ counted: 3, attended: 2, excused: 1, ratePct: 67, excusedPct: 33 })
    expect(zakiGroup.thisMonth).toMatchObject({ ...thisMonth, ...tallyOf(haniaZaki, T, thisMonth) })
    expect(zakiGroup.lastMonth).toMatchObject({ ...lastMonth, ...tallyOf(haniaZaki, T, lastMonth) })
    expect(zakiGroup.missedThisMonth.map((missed) => missed.occurrenceId)).toEqual(
      day(-10) >= thisMonth.from ? [z2] : [],
    )
    expect(zakiGroup.missedThisMonth.every((missed) => missed.excused)).toBe(true)
    expect(pool).toMatchObject({ groupName: 'Basen — początkujący', sectionId: family.pool })
    expect(pool.season).toMatchObject({ to: T, ...tallyOf(haniaPool, T, { from: day(-30), to: T }) })
    expect(pool.season).toMatchObject({ counted: 1, attended: 0, excused: 0, ratePct: 0 })
    expect(pool.missedThisMonth).toEqual(
      day(-8) >= thisMonth.from ? [expect.objectContaining({ occurrenceId: p1, excused: false })] : [],
    )
    // Nothing about the group or another child: no fading flag, no window, no other person, no match.
    const text = JSON.stringify(view)
    for (const absent of ['fading', 'last4Weeks', 'children', 'unsettled', kuba, stas, zofiaId, match.session.id]) {
      expect(text).not.toContain(absent)
    }

    const ewaRead = await readPerson(request, ewa.token, hania)
    expect(ewaRead.status, JSON.stringify(ewaRead.body)).toBe(200)
    expect(ewaRead.body).toEqual(view)

    // A ward of 16 with an own account and an adult member read themselves.
    const kubaRead = await readPerson(request, family.elder.token, kuba)
    expect(kubaRead.status, JSON.stringify(kubaRead.body)).toBe(200)
    expect(kubaRead.body?.groups.map((group) => [group.groupId, group.season.counted, group.season.attended])).toEqual([
      [family.zaki, 3, 1],
    ])
    expect(JSON.stringify(kubaRead.body)).not.toContain(hania)
    const zofiaRead = await readPerson(request, zofia.token, zofiaId)
    expect(zofiaRead.status, JSON.stringify(zofiaRead.body)).toBe(200)
    expect(zofiaRead.body?.groups.map((group) => [group.groupId, group.season.ratePct])).toEqual([
      [family.poolGroup, 100],
    ])

    // --- TEST-ST09 (person route): nobody else gets data ---
    for (const [who, token, personId] of [
      ['the other family’s guardian', family.other.guardian.token, hania],
      ['Kuba about his sister', family.elder.token, hania],
      ['Anna about the other family’s child', family.guardian.token, stas],
      ['the administrator without a grant', admin, hania],
      ['Zofia about Hania', zofia.token, hania],
      ['a random id', family.guardian.token, '00000000-0000-4000-8000-000000000000'],
    ] as const) {
      const refused = await readPerson(request, token, personId)
      expect(refused.status, `${who}: ${JSON.stringify(refused.body)}`).toBe(404)
      expect(JSON.stringify(refused.body)).not.toContain('season')
    }
    // Staff without the member role's feature: 403 before any record is read; with it, 404 like the others.
    const instructor = await readPerson(request, family.instructor.token, hania)
    expect([403, 404], JSON.stringify(instructor.body)).toContain(instructor.status)
    expect(JSON.stringify(instructor.body)).not.toContain('season')

    // --- The phone cards ---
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
    await page.setViewportSize({ width: 375, height: 812 })

    // Anna on Hania's page.
    await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    await prepareForAccessibilityScan(page)
    await page.goto(`/club/wards/${hania}`)
    const card = await expectCard(page, 'club-ward-attendance', ['Basen — początkujący', 'Żaki'])
    const zakiBlock = card.getByTestId('attendance-person-group').nth(1)
    await expect(zakiBlock.getByTestId('attendance-person-season')).toContainText('67%')
    await expect(zakiBlock.getByTestId('attendance-person-season')).toContainText(
      uiTextIn('en', 'activities.attendanceStats.excusedShare').replace('{value}', '33%'),
    )
    await expect(zakiBlock.getByTestId('attendance-person-missed-count')).toHaveText(
      uiText('activities.attendanceStats.missedThisMonth', {
        params: { count: String(zakiGroup.missedThisMonth.length) },
      }),
    )
    await expect(card).not.toContainText('Staś')
    await expectNoPageOverflow(page)
    const violations = await scanInColorSchemes(page, testInfo, '/club/wards', async () => {
      await expect(page.getByTestId('club-ward-attendance')).toBeVisible()
    })
    expect(violations).toEqual({})

    // The club's language: the Polish catalogue.
    expect((await updateClubSettings(request, admin, { defaultLocale: 'pl' })).status).toBe(200)
    await page.reload()
    await expect(
      page
        .getByTestId('club-ward-attendance')
        .getByRole('heading', { name: uiTextIn('pl', 'activities.attendanceStats.title'), exact: true }),
    ).toBeVisible()
    expect((await updateClubSettings(request, admin, { defaultLocale: 'en' })).status).toBe(200)

    // Kuba (16, own account) and Zofia (adult member) on their profiles.
    for (const [member, groupName] of [
      [family.elder, 'Żaki'],
      [zofia, 'Basen — początkujący'],
    ] as const) {
      await page.context().clearCookies()
      await signInBrowser(page, request, club, member.userId, member.email)
      await page.goto('/club/profile')
      await expectCard(page, 'club-own-attendance', [groupName])
    }
    await expectNoPageOverflow(page)

    expect(errors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
