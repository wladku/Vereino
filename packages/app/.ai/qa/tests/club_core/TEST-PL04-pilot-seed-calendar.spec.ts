import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { capturedCount, getAuthToken } from '../_fixtures/auth'
import { addDays } from '../_fixtures/activities'
import { call, uniqueSuffix } from '../_fixtures/club'
import { confirmPassword, linkFor, startLink } from '../_fixtures/invitation-links'
import {
  createPilotClub,
  deletePilotClubs,
  seedPilot,
  seededCounts,
  writeProfile,
  type PilotClub,
} from '../_fixtures/pilot-seed'

// TEST-PL04 (pilot club seed spec phase 2, PL-REQ-07, 08, 09, 12, PL-AC-07, PL-AC-09; #968): `seed-pilot` gives a pilot
// club its training calendar. Signed in as the test coach (activated with the personal invitation link), the coach
// reads through the real routes four weeks of closed sessions with attendance, group 1's unsettled session (the
// Obecność reminder), the past match with its score, two declared absences on each group's next session, a cancelled
// session with its reason, an upcoming match per group with the deadline two days before, a session today or
// tomorrow, and the outlines on group 1's upcoming sessions and on group 2's next session. A second run changes
// nothing and no e-mail reached the test addresses. Dates are relative to the real date (the anchor of the run).
test.describe.configure({ timeout: 900_000 })

type Session = { group: string; date: string; start: string; end: string; occurrenceId: string }
type Seeded = {
  status: string
  anchorDate: string
  counts: Record<string, { created: number; existing: number }>
  groups: { key: string; name: string; id: string }[]
  testCoach: { personId: string }
  pastMatch: Session & { score: string }
  unsettledSession: Session
  upcomingMatches: (Session & { confirmByHoursBefore: number })[]
  liftsMatch: Session | null
  cancelledSession: Session & { reason: string }
  nextSessions: (Session & { absent: string[] })[]
  oneOffSession: Session | null
  outlineTopics: { series: string; session: string | null }
}
/** A session of the coach's calendar (`GET /api/activities/calendar?as=coach`), the fields this test reads. */
type Entry = {
  id: string
  groupId: string | null
  occurrenceDate: string | null
  startAt: string | null
  endAt: string | null
  status: string | null
  cancelReason: string | null
  score: { home: number; away: number } | null
}
type AttendanceList = {
  rows: {
    personId: string
    firstName: string | null
    lastName: string | null
    declared: string | null
    actual: string | null
  }[]
}

async function confirmByMinutes(ids: string[]) {
  return withClient(async (client) => {
    const { rows } = await client.query<{ id: string; minutes: number | null }>(
      `select id, confirm_by_minutes_before as minutes from activities_occurrences where id = any($1)`,
      [ids],
    )
    return new Map(rows.map((row) => [row.id, row.minutes]))
  })
}

async function outlines(organizationId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{ topic: string; activity_id: string | null; occurrence_id: string | null }>(
      `select topic, activity_id, occurrence_id from training_outlines where organization_id = $1 and deleted_at is null`,
      [organizationId],
    )
    return rows
  })
}

test('TEST-PL04 seed-pilot seeds the training calendar the test coach sees', async ({ request }) => {
  const superToken = await getAuthToken(request, 'superadmin')
  const suffix = uniqueSuffix()
  const clubs: PilotClub[] = []
  try {
    const club = createPilotClub(`pl04-${suffix}`)
    clubs.push(club)
    const profile = writeProfile(suffix)

    const first = seedPilot(club.slug, profile.path)
    expect(first.exitCode, JSON.stringify(first.output) + first.stderr.slice(-3000)).toBe(0)
    const seeded = first.output as unknown as Seeded
    expect(seeded.status).toBe('seeded')
    const anchor = seeded.anchorDate
    const [groupOne, groupTwo] = seeded.groups
    // The seed itself sent nothing: no declaration, cancellation or match notice reached the test addresses.
    expect(capturedCount(profile.coachEmail)).toBe(0)
    expect(capturedCount(profile.parentEmail)).toBe(0)

    // The test coach, activated by the club's administrator with the personal invitation link (#888).
    const adminPassword = `Vereino-${uniqueSuffix()}-Aa1!`
    const reset = await call(request, 'PUT', '/api/auth/users', superToken, {
      data: { id: club.adminUserId, password: adminPassword },
    })
    expect(reset.status, JSON.stringify(reset.body)).toBe(200)
    const adminToken = await getAuthToken(request, club.adminEmail, adminPassword)
    const started = await startLink(request, await linkFor(request, adminToken, seeded.testCoach.personId))
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    const coachToken = await getAuthToken(
      request,
      profile.coachEmail,
      await confirmPassword(request, String(started.body?.url)),
    )
    // The coach's calendar: what Today, the Obecność reminder and the calendar page read (the coach holds
    // `activities.coach`, not the panel's `activities.view`).
    const calendar = async (from: string, to: string) => {
      const result = await call<{ items: { occurrence: Entry }[] }>(
        request,
        'GET',
        `/api/activities/calendar?as=coach&from=${from}&to=${to}`,
        coachToken,
      )
      expect(result.status, JSON.stringify(result.body)).toBe(200)
      return (result.body?.items ?? []).map((item) => item.occurrence)
    }
    const attendance = async (id: string) => {
      const result = await call<AttendanceList>(
        request,
        'GET',
        `/api/activities/occurrences/${id}/attendance`,
        coachToken,
      )
      expect(result.status, JSON.stringify(result.body)).toBe(200)
      return result.body?.rows ?? []
    }

    // Four weeks of history: every past session closed with all nine children marked, except group 1's unsettled one.
    const history = await calendar(addDays(anchor, -28), addDays(anchor, -1))
    const pastTraining = history.filter((item) => item.id !== seeded.pastMatch.occurrenceId)
    expect(pastTraining.length).toBeGreaterThanOrEqual(8)
    expect(pastTraining.filter((item) => item.status !== 'done').map((item) => item.id)).toEqual([
      seeded.unsettledSession.occurrenceId,
    ])
    const closed = pastTraining.find((item) => item.status === 'done') as Entry
    const marked = await attendance(closed.id)
    expect(marked.filter((row) => row.actual !== null)).toHaveLength(9)
    expect(marked.every((row) => ['present', 'late', 'absent'].includes(String(row.actual)))).toBe(true)
    const allRows = (
      await Promise.all(pastTraining.filter((item) => item.status === 'done').map((item) => attendance(item.id)))
    ).flat()
    expect(allRows.some((row) => row.actual === 'absent' && row.declared === 'no')).toBe(true)

    // The Obecność reminder: group 1's session ended more than 24 hours ago and is still open.
    const cutoff = Date.now() - 24 * 3_600_000
    const unsettled = history.filter((item) => item.status === 'planned' && Date.parse(String(item.endAt)) <= cutoff)
    expect(unsettled.map((item) => item.id)).toEqual([seeded.unsettledSession.occurrenceId])
    expect(unsettled[0]?.groupId).toBe(groupOne.id)

    // The past match: closed, with its score.
    const match = history.find((item) => item.id === seeded.pastMatch.occurrenceId)
    expect(match?.status).toBe('done')
    expect(match?.score).toMatchObject({ home: 3, away: 1 })
    expect(seeded.pastMatch.score).toBe('3:1')

    // Each group's next session carries the two absences its guardians declared.
    expect(seeded.nextSessions).toHaveLength(2)
    for (const next of seeded.nextSessions) {
      expect(next.date > anchor).toBe(true)
      const rows = await attendance(next.occurrenceId)
      const declined = rows.filter((row) => row.declared === 'no')
      expect(declined).toHaveLength(2)
      expect(declined.map((row) => `${String(row.firstName)} ${String(row.lastName)}`).sort()).toEqual(
        [...next.absent].sort(),
      )
    }

    // The upcoming weeks: group 1's cancelled session with its reason, a match per group with confirm-by 2 days before.
    const ahead = await calendar(anchor, addDays(anchor, 21))
    const cancelled = ahead.find((item) => item.id === seeded.cancelledSession.occurrenceId) as Entry
    expect(cancelled.status).toBe('cancelled')
    expect(cancelled.cancelReason).toBe(seeded.cancelledSession.reason)
    expect(ahead.filter((item) => item.status === 'cancelled')).toHaveLength(1)
    expect(seeded.upcomingMatches).toHaveLength(2)
    const deadlines = await confirmByMinutes(seeded.upcomingMatches.map((upcoming) => upcoming.occurrenceId))
    for (const upcoming of seeded.upcomingMatches) {
      const item = ahead.find((entry) => entry.id === upcoming.occurrenceId) as Entry
      expect(item.status).toBe('planned')
      expect(deadlines.get(upcoming.occurrenceId)).toBe(2 * 24 * 60)
      expect(upcoming.confirmByHoursBefore).toBe(48)
      expect(upcoming.date >= addDays(anchor, 12) && upcoming.date <= addDays(anchor, 18)).toBe(true)
    }

    // A session today or tomorrow, the one-off training when no group trains on either day.
    const soon = ahead.filter((item) => {
      const date = item.occurrenceDate
      return item.status === 'planned' && (date === anchor || date === addDays(anchor, 1))
    })
    expect(soon.length).toBeGreaterThan(0)
    if (seeded.oneOffSession) expect(soon.map((item) => item.id)).toContain(seeded.oneOffSession.occurrenceId)

    // The outlines: the series outline of group 1, copied into its upcoming planned sessions, and group 2's session one.
    const rows = await outlines(club.organizationId)
    const series = rows.filter((row) => row.activity_id !== null)
    expect(series.map((row) => row.topic)).toEqual([seeded.outlineTopics.series])
    const groupOneUpcoming = ahead.filter((item) => item.groupId === groupOne.id && item.status === 'planned')
    const copied = new Set(
      rows.filter((row) => row.topic === seeded.outlineTopics.series).map((row) => row.occurrence_id),
    )
    // The series sessions only: group 1's upcoming matches (the near away one too, #1686) and the one-off are not part
    // of the series.
    const notSeries = new Set([
      ...seeded.upcomingMatches.map((entry) => entry.occurrenceId),
      seeded.liftsMatch?.occurrenceId,
      seeded.oneOffSession?.occurrenceId,
    ])
    const seriesUpcoming = groupOneUpcoming.filter(
      (item) => !notSeries.has(item.id) && Date.parse(String(item.startAt)) >= Date.now(),
    )
    expect(seriesUpcoming.length).toBeGreaterThan(0)
    expect(seriesUpcoming.filter((item) => !copied.has(item.id)).map((item) => item.occurrenceDate)).toEqual([])
    const groupTwoNext = seeded.nextSessions.find((entry) => entry.group === groupTwo.name) as Session
    expect(rows.find((row) => row.occurrence_id === groupTwoNext.occurrenceId)?.topic).toBe(
      seeded.outlineTopics.session,
    )

    // A second run changes nothing.
    const before = await seededCounts(club.organizationId)
    const second = seedPilot(club.slug, profile.path)
    expect(second.exitCode, JSON.stringify(second.output) + second.stderr.slice(-2000)).toBe(0)
    expect(second.output).toMatchObject({ status: 'unchanged' })
    expect(await seededCounts(club.organizationId)).toEqual(before)
    expect(capturedCount(profile.parentEmail)).toBe(0)
  } finally {
    await deletePilotClubs(request, superToken, clubs)
  }
})
