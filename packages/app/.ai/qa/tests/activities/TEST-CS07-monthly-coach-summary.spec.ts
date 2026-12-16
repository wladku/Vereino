import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { createActivity, getOccurrence, moveOccurrence, readNotifications, zoneInstant } from '../_fixtures/activities'
import { familyFor, saveAttendanceList, sessionsOf } from '../_fixtures/attendance'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, call, createClub, mercato, type Club } from '../_fixtures/club'
import { signedInStaff } from '../_fixtures/groups'
import { getMe, putMe } from '../_fixtures/members'

// Coach substitutions spec TEST-CS07 (REQ-CS08, BR-CS7, AC-CS06, J-CS04, Q-CS08; phase 3, #1583): last month Marek
// led a 60-minute training and a 90-minute match, handed a 75-minute training over to Bartek and left a training
// unsettled; Irena led a 45-minute pool class. The monthly coach summary job (`activities monthly-coach-summary`, the
// CLI twin of the club job `activities:monthly-coach-summary`):
// - on the 1st sends nothing (the summary day is the 2nd);
// - a dry run counts and writes nothing;
// - the club's run of the 2nd was missed, so the run of the 3rd catches up: the administrator gets the whole club
//   (3 coaches, 4 sessions, 4.5 h, 1 substitution, 1 unsettled), the academy coordinator her section (2, 3, 3.8 h, 1,
//   1), the pool coordinator his (1, 1, 0.8 h, 0, 0) — each linking to the backend report on that month — and each
//   coach their own line linking to My units; one marker row is written;
// - a second run that day and the next day's run send nothing.
// The club has the job (its job-state row at 07:00 club time); `activities set-up-club` run twice adds no second row.
test.describe.configure({ timeout: 600_000 })

const JOB = 'activities:monthly-coach-summary'

type Counts = { month: string | null; alreadySent: boolean; monthNotified: number; ownNotified: number }
type Run = { now: string; dryRun: boolean; counts: Counts }

/** A `YYYY-MM` month by name, as the notice writes it in the recipient's locale (#1606). */
function monthName(month: string, locale: 'en' | 'pl'): string {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, monthNumber - 1, 1)),
  )
}

function previousMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, monthNumber - 2, 1))
  return `${String(date.getUTCFullYear())}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function runSummary(club: Club, now: string, dryRun = false): Run {
  return mercato([
    'activities',
    'monthly-coach-summary',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
    '--now',
    now,
    ...(dryRun ? ['--dry-run'] : []),
  ]) as Run
}

async function markers(club: Club, month: string): Promise<number> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ count: string }>(
      'select count(*)::text as count from activities_coach_summary_runs where organization_id = $1 and month = $2',
      [club.tenant.organizationId, month],
    )
    return Number(rows[0]?.count ?? 0)
  })
}

async function jobRows(club: Club) {
  return withClient(async (client) => {
    const { rows } = await client.query<{ next_due_at: Date | null }>(
      'select next_due_at from foundation_club_jobs where organization_id = $1 and job_key = $2',
      [club.tenant.organizationId, JOB],
    )
    return rows
  })
}

async function summaries(request: APIRequestContext, token: string, type: string) {
  return (await readNotifications(request, token)).filter((item) => item.type === type)
}

/** A training slot of a new weekly series today, at its own hour, so no two series of a coach collide. */
let nextSlot = 6

/**
 * A session of last month to close later: the first session of a new weekly series (a one-off event cannot be a
 * training), moved by the administrator to `day` `times.from`–`times.to`; returns it with its version.
 */
async function pastSession(
  request: APIRequestContext,
  club: Club,
  input: { groupId: string; placeId: string; name: string; type: string; coachPersonId: string; day: string },
  times: { from: string; to: string },
): Promise<{ id: string; version: string }> {
  const slot = String(nextSlot).padStart(2, '0')
  nextSlot += 1
  const { id: activityId } = await createActivity(request, club.adminToken, {
    groupId: input.groupId,
    name: input.name,
    type: input.type,
    placeId: input.placeId,
    coachPersonId: input.coachPersonId,
    startsOn: calendarDate(),
    startTime: `${slot}:00`,
    endTime: `${slot}:45`,
  })
  const first = (await sessionsOf(request, club, activityId)).at(0)
  if (!first) throw new Error(`[test] ${input.name} has no session`)
  const moved = await moveOccurrence(
    request,
    club.adminToken,
    first.id,
    { startAt: zoneInstant(input.day, times.from), endAt: zoneInstant(input.day, times.to) },
    first.updatedAt,
  )
  expect(moved.status, JSON.stringify(moved.body)).toBe(200)
  return { id: first.id, version: String(moved.body?.updatedAt) }
}

async function close(request: APIRequestContext, token: string, id: string, version: string) {
  const closed = await saveAttendanceList(request, token, id, { entries: [], complete: true }, version)
  expect(closed.status, JSON.stringify(closed.body)).toBe(200)
}

/** The hour and minute of an instant in a time zone, e.g. "07:00". */
function localTime(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at)
}

test('TEST-CS07 the monthly coach summary goes out once per month, with a catch-up after a missed day', async ({
  request,
}) => {
  const club = await createClub(request, 'test-cs07')
  try {
    const thisMonth = calendarDate().slice(0, 7)
    const month = previousMonth(thisMonth)
    const family = await familyFor(request, club)
    const marek = family.coach
    const irena = family.instructor
    const bartek = await signedInStaff(request, club, { firstName: 'Bartek', lastName: 'Zastępca', role: 'coach' })
    const zaki = { groupId: family.zaki, placeId: family.pitch, coachPersonId: marek.personId }
    // Irena reads in English; everyone else in the club's Polish: each notice is written in its reader's locale (#1606).
    const irenaMe = await getMe(request, irena.token)
    const english = await putMe(request, irena.token, { preferredLocale: 'en' }, irenaMe.body?.person.updatedAt)
    expect(english.status, JSON.stringify(english.body)).toBe(200)
    const polishMonth = monthName(month, 'pl')

    // --- Last month ---
    const own = await pastSession(
      request,
      club,
      { ...zaki, name: 'Trening', type: 'training', day: `${month}-10` },
      { from: '16:00', to: '17:00' },
    )
    const matchDay = await pastSession(
      request,
      club,
      { ...zaki, name: 'Mecz', type: 'match', day: `${month}-11` },
      { from: '10:00', to: '11:30' },
    )
    const handed = await pastSession(
      request,
      club,
      { ...zaki, name: 'Trening zastępstwo', type: 'training', day: `${month}-12` },
      { from: '16:00', to: '17:15' },
    )
    await pastSession(
      request,
      club,
      { ...zaki, name: 'Trening nierozliczony', type: 'training', day: `${month}-13` },
      { from: '16:00', to: '17:00' },
    )
    const pool = await pastSession(
      request,
      club,
      {
        groupId: family.poolGroup,
        placeId: family.poolPlace,
        coachPersonId: irena.personId,
        name: 'Basen',
        type: 'training',
        day: `${month}-10`,
      },
      { from: '08:00', to: '08:45' },
    )
    const assigned = await call(
      request,
      'POST',
      `/api/activities/occurrences/${handed.id}/coach`,
      family.academyCoordinator.token,
      { data: { coachPersonId: bartek.personId }, headers: { [OPTIMISTIC_LOCK_HEADER]: handed.version } },
    )
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(200)
    const reread = await getOccurrence(request, club.adminToken, handed.id)
    await close(request, marek.token, own.id, own.version)
    await close(request, marek.token, matchDay.id, matchDay.version)
    await close(request, bartek.token, handed.id, String(reread.body?.updatedAt))
    await close(request, irena.token, pool.id, pool.version)

    // --- The 1st: not the summary day yet ---
    const first = runSummary(club, zoneInstant(`${thisMonth}-01`, '07:05'))
    expect(first.counts).toEqual({ month: null, alreadySent: false, monthNotified: 0, ownNotified: 0 })

    // --- A dry run counts the three staff notices and three coach lines, and writes nothing ---
    const third = zoneInstant(`${thisMonth}-03`, '07:05')
    const dry = runSummary(club, third, true)
    expect(dry.counts).toEqual({ month, alreadySent: false, monthNotified: 3, ownNotified: 3 })
    expect(await markers(club, month)).toBe(0)
    expect(await summaries(request, club.adminToken, 'activities.coach_summary_month')).toEqual([])

    // --- The run of the 3rd catches up the missed 2nd ---
    const sent = runSummary(club, third)
    expect(sent.counts).toEqual({ month, alreadySent: false, monthNotified: 3, ownNotified: 3 })
    expect(await markers(club, month)).toBe(1)
    const link = `/backend/activities/reports/coach-units?month=${month}`
    const adminNotices = await summaries(request, club.adminToken, 'activities.coach_summary_month')
    expect(adminNotices).toHaveLength(1)
    expect(adminNotices[0]).toMatchObject({
      linkHref: link,
      bodyVariables: {
        month: polishMonth,
        coaches: '3',
        sessions: '4',
        hours: '4,5',
        substitutions: '1',
        unsettled: '1',
      },
    })
    const academy = await summaries(request, family.academyCoordinator.token, 'activities.coach_summary_month')
    expect(academy).toHaveLength(1)
    expect(academy[0]).toMatchObject({
      linkHref: link,
      bodyVariables: {
        month: polishMonth,
        coaches: '2',
        sessions: '3',
        hours: '3,8',
        substitutions: '1',
        unsettled: '1',
      },
    })
    const poolSummary = await summaries(request, family.poolCoordinator.token, 'activities.coach_summary_month')
    expect(poolSummary).toHaveLength(1)
    expect(poolSummary[0]).toMatchObject({
      bodyVariables: {
        month: polishMonth,
        coaches: '1',
        sessions: '1',
        hours: '0,8',
        substitutions: '0',
        unsettled: '0',
      },
    })
    const ownLink = `/club/coach/units?month=${month}`
    const lines: Array<[string, Record<string, string>]> = [
      [marek.token, { month: polishMonth, sessions: '2', hours: '2,5', substitutions: '0', unsettled: '1' }],
      [bartek.token, { month: polishMonth, sessions: '1', hours: '1,3', substitutions: '1', unsettled: '0' }],
      [irena.token, { month: monthName(month, 'en'), sessions: '1', hours: '0.8', substitutions: '0', unsettled: '0' }],
    ]
    for (const [token, variables] of lines) {
      const mine = await summaries(request, token, 'activities.coach_summary_own')
      expect(mine).toHaveLength(1)
      expect(mine[0]).toMatchObject({ linkHref: ownLink, bodyVariables: variables })
    }
    // A coach is no coordinator: no month notice.
    expect(await summaries(request, marek.token, 'activities.coach_summary_month')).toEqual([])

    // --- A second run that day and the next day's run send nothing ---
    for (const now of [third, zoneInstant(`${thisMonth}-04`, '07:05')]) {
      expect(runSummary(club, now).counts).toEqual({ month, alreadySent: true, monthNotified: 0, ownNotified: 0 })
    }
    expect(await markers(club, month)).toBe(1)
    expect(await summaries(request, club.adminToken, 'activities.coach_summary_month')).toHaveLength(1)
    expect(await summaries(request, marek.token, 'activities.coach_summary_own')).toHaveLength(1)

    // --- The club's setup gives it the job, once (a settings change already re-registered it through
    // `activities:reregister-schedule`; set-up-club, the backfill for older clubs, adds no second row) ---
    for (let run = 0; run < 2; run += 1) {
      expect(
        mercato(['activities', 'set-up-club', '--tenant', club.tenant.tenantId, '--org', club.tenant.organizationId]),
      ).toMatchObject({ schedules: { monthlyCoachSummary: true } })
    }
    const rows = await jobRows(club)
    expect(rows).toHaveLength(1)
    // 07:00 club time plus the club's stable spread of 0–20 minutes (`DAILY_SPREAD_MS`, DD-M05).
    expect(localTime(new Date(rows[0].next_due_at as Date), 'Europe/Warsaw')).toMatch(/^07:([01]\d|20)$/)
  } finally {
    await club.cleanup()
  }
})
