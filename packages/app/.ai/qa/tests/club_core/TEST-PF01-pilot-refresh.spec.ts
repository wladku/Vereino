import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { capturedCount, getAuthToken } from '../_fixtures/auth'
import { addDays } from '../_fixtures/activities'
import { call, uniqueSuffix } from '../_fixtures/club'
import { confirmPassword, linkFor, startLink } from '../_fixtures/invitation-links'
import {
  attendanceRows,
  clubSessions,
  clubToday,
  createPilotClub,
  deletePilotClubs,
  moveClubBack,
  refreshPilot,
  seedPilot,
  seededCounts,
  writeRefreshProfile,
  type PilotClub,
} from '../_fixtures/pilot-seed'

// TEST-PF01 (pilot club refresh spec phase 1, PF-REQ-01…07, 10, 11, PF-AC-01, 02, 03, 05; #1608): a pilot club seeded
// four weeks ago is rolled forward to today by `seed-pilot --refresh`. The seed runs today and its calendar is then
// moved back 28 days ("four weeks later"); a person closed one session of the gap themselves and a guardian declared an
// absence on a later session. After the refresh every session of the last 28 days is closed except group 1's latest one
// two days back or more (the one Obecność reminder the test coach sees), each group's next session carries two
// declared absences, a session of the next 14 days is cancelled, each team group has a match ahead, there is a session
// today or tomorrow, the person's rows are unchanged and nobody got an e-mail. A second refresh writes nothing.
test.describe.configure({ timeout: 900_000 })

type Refreshed = {
  status: string
  anchorDate: string
  groups: { id: string; name: string }[]
  testCoach: { personId: string }
  openSession: { occurrenceId: string; date: string } | null
  nextSessions: { occurrenceId: string; date: string; declaredAbsences: number }[]
  cancelledSession: { occurrenceId: string; date: string } | null
  upcomingMatches: { group: string; date: string }[]
  todayOrTomorrow: { date: string } | null
  counts: Record<string, { created: number; existing: number }>
}

test('TEST-PF01 seed-pilot --refresh rolls a seeded pilot club forward to today', async ({ request }) => {
  test.setTimeout(900_000)
  const superToken = await getAuthToken(request, 'superadmin')
  const suffix = uniqueSuffix()
  const clubs: PilotClub[] = []
  try {
    const club = createPilotClub(`pf01-${suffix}`)
    clubs.push(club)
    const profile = writeRefreshProfile(suffix)
    const seeded = seedPilot(club.slug, profile.path)
    expect(seeded.exitCode, JSON.stringify(seeded.output) + seeded.stderr.slice(-3000)).toBe(0)
    await moveClubBack(club.organizationId, 28)
    const today = clubToday()

    // What people entered in the four weeks: a coach closed one session of group 2 themselves, a guardian declared an
    // absence on one of group 2's sessions next week.
    const [groupOneId, groupTwoId] = (seeded.output?.groups as { id: string }[]).map((group) => group.id)
    const before = await clubSessions(club.organizationId)
    const gap = before.filter(
      (row) =>
        row.group_id === groupTwoId &&
        row.status === 'planned' &&
        row.recurrence_rule !== null &&
        row.occurrence_date >= addDays(today, -20) &&
        row.occurrence_date <= addDays(today, -10),
    )
    const later = before.filter(
      (row) => row.group_id === groupTwoId && row.status === 'planned' && row.occurrence_date >= addDays(today, 5),
    )
    expect(gap.length).toBeGreaterThan(0)
    expect(later.length).toBeGreaterThan(0)
    const closedByCoach = gap[0].id
    const declaredByGuardian = later[0].id
    await withClient(async (client) => {
      const { rows: members } = await client.query<{ person_id: string; guardian_id: string }>(
        `select m.person_id, g.guardian_person_id as guardian_id
           from groups_memberships m join people_guardianships g on g.ward_person_id = m.person_id
          where m.group_id = $1 and m.role = 'participant' and m.deleted_at is null and g.deleted_at is null
          order by m.person_id limit 2`,
        [groupTwoId],
      )
      const coach = String(seeded.output && (seeded.output.testCoach as { personId: string }).personId)
      await client.query(
        `insert into activities_attendances (id, tenant_id, organization_id, occurrence_id, person_id, declared,
           declaration_status, source, actual, marked_by_person_id, marked_as_role, created_at, updated_at)
         values (gen_random_uuid(), $1, $2, $3, $4, 'unknown', 'final', 'staff', 'late', $5, 'coach', now(), now())`,
        [club.tenantId, club.organizationId, closedByCoach, members[0].person_id, coach],
      )
      await client.query(`update activities_occurrences set status = 'done' where id = $1`, [closedByCoach])
      await client.query(
        `insert into activities_attendances (id, tenant_id, organization_id, occurrence_id, person_id, declared,
           declared_by_person_id, declared_at, declaration_status, source, created_at, updated_at)
         values (gen_random_uuid(), $1, $2, $3, $4, 'no', $5, now(), 'final', 'link', now(), now())`,
        [club.tenantId, club.organizationId, declaredByGuardian, members[1].person_id, members[1].guardian_id],
      )
    })
    const coachRows = await attendanceRows(closedByCoach)
    const guardianRows = await attendanceRows(declaredByGuardian)

    // A dry run plans and writes nothing.
    const countsBefore = await seededCounts(club.organizationId)
    const dry = refreshPilot([club.slug], { dryRun: true })
    expect(dry.exitCode, JSON.stringify(dry.lines) + dry.stderr.slice(-3000)).toBe(0)
    expect(dry.lines[0]).toMatchObject({ status: 'dry-run' })
    expect((dry.lines[0].planned as Record<string, number>).closedSessions).toBeGreaterThan(0)
    expect(await seededCounts(club.organizationId)).toEqual(countsBefore)

    const first = refreshPilot([club.slug])
    expect(first.exitCode, JSON.stringify(first.lines) + first.stderr.slice(-3000)).toBe(0)
    const refreshed = first.lines[0] as unknown as Refreshed
    expect(refreshed.status).toBe('refreshed')
    expect(refreshed.anchorDate).toBe(today)
    expect(refreshed.groups.map((group) => group.id)).toEqual([groupOneId, groupTwoId])

    // The last 28 days: closed, except group 1's held session.
    const after = await clubSessions(club.organizationId)
    const window = after.filter((row) => row.occurrence_date >= addDays(today, -28) && row.occurrence_date < today)
    expect(window.filter((row) => row.recurrence_rule !== null).length).toBeGreaterThanOrEqual(12)
    const open = window.filter((row) => row.status === 'planned')
    expect(open.map((row) => row.id)).toEqual([refreshed.openSession?.occurrenceId])
    expect(open[0].group_id).toBe(groupOneId)
    expect(open[0].occurrence_date <= addDays(today, -2)).toBe(true)
    const closed = window.find((row) => row.status === 'done' && row.id !== closedByCoach) as { id: string }
    const marks = await attendanceRows(closed.id)
    expect(marks.length).toBe(9)
    expect(marks.every((row) => ['present', 'late', 'absent'].includes(String(row.actual)))).toBe(true)

    // The upcoming weeks.
    expect(refreshed.nextSessions).toHaveLength(2)
    for (const next of refreshed.nextSessions) {
      expect(next.date > today).toBe(true)
      const rows = await attendanceRows(next.occurrenceId)
      expect(rows.filter((row) => row.declared === 'no').length).toBeGreaterThanOrEqual(2)
    }
    const cancelled = after.filter(
      (row) => row.status === 'cancelled' && row.occurrence_date > today && row.occurrence_date <= addDays(today, 14),
    )
    expect(cancelled.map((row) => row.id)).toContain(refreshed.cancelledSession?.occurrenceId)
    for (const groupId of [groupOneId, groupTwoId]) {
      const match = after.find(
        (row) =>
          row.group_id === groupId &&
          row.type === 'match' &&
          row.status === 'planned' &&
          row.occurrence_date >= today &&
          row.occurrence_date <= addDays(today, 21),
      )
      expect(match, `upcoming match of ${groupId}`).toBeDefined()
    }
    expect(
      after.some(
        (row) => row.status === 'planned' && (row.occurrence_date === today || row.occurrence_date === addDays(today, 1)),
      ),
    ).toBe(true)

    // What people entered is as they left it.
    expect(await attendanceRows(closedByCoach)).toEqual(coachRows)
    expect(after.find((row) => row.id === closedByCoach)?.status).toBe('done')
    const guardianAfter = await attendanceRows(declaredByGuardian)
    for (const row of guardianRows) expect(guardianAfter).toContainEqual(row)

    // The Obecność reminder the test coach sees, through the coach's own calendar: exactly one.
    const adminPassword = `Vereino-${uniqueSuffix()}-Aa1!`
    const reset = await call(request, 'PUT', '/api/auth/users', superToken, {
      data: { id: club.adminUserId, password: adminPassword },
    })
    expect(reset.status, JSON.stringify(reset.body)).toBe(200)
    const adminToken = await getAuthToken(request, club.adminEmail, adminPassword)
    const started = await startLink(request, await linkFor(request, adminToken, refreshed.testCoach.personId))
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    const coachToken = await getAuthToken(
      request,
      profile.coachEmail,
      await confirmPassword(request, String(started.body?.url)),
    )
    const calendar = await call<{ items: { occurrence: { id: string; status: string | null; endAt: string | null } }[] }>(
      request,
      'GET',
      `/api/activities/calendar?as=coach&from=${addDays(today, -60)}&to=${today}`,
      coachToken,
    )
    expect(calendar.status, JSON.stringify(calendar.body)).toBe(200)
    const cutoff = Date.now() - 24 * 3_600_000
    const reminders = (calendar.body?.items ?? [])
      .map((item) => item.occurrence)
      .filter((item) => item.status === 'planned' && Date.parse(String(item.endAt)) <= cutoff)
    expect(reminders.map((item) => item.id)).toEqual([refreshed.openSession?.occurrenceId])

    // Nothing is announced.
    expect(capturedCount(profile.coachEmail)).toBe(0)
    expect(capturedCount(profile.parentEmail)).toBe(0)

    // A second refresh the same day writes nothing.
    const counts = await seededCounts(club.organizationId)
    const second = refreshPilot([club.slug])
    expect(second.exitCode, JSON.stringify(second.lines) + second.stderr.slice(-2000)).toBe(0)
    expect(second.lines[0]).toMatchObject({ status: 'unchanged' })
    expect(await seededCounts(club.organizationId)).toEqual(counts)
  } finally {
    await deletePilotClubs(request, superToken, clubs)
  }
})
