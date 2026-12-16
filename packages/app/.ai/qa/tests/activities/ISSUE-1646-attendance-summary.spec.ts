import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, createActivity, weekdayOf } from '../_fixtures/activities'
import { addParticipants, sessionsOf } from '../_fixtures/attendance'
import { APP_ROOT, calendarDate, createClub, type Club } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { createGroup } from '../_fixtures/groups'

// Issue #1646 (grant settlement spec DD-G11; Ask First approved by the owner on 2026-12-09): the generic DI read service
// `activitiesAttendanceSummary`, called the way another module calls it — resolved from a request container and given
// the caller's own club scope. Two clubs, each with a group of three participants and a weekly series whose sessions
// are put on fixed days in March 2026 (Europe/Warsaw): club A's first one done with marks present, late and absent, its
// second cancelled, its third outside the range; club B's first one done with one present mark, its second left planned.
// - Club A's call with club B's group ids answers no rows, and with both clubs' ids only A's own sessions.
// - Without `named` a session has no per-person list; with `named` it lists person ids and marks, nothing else.
// - The cancelled session comes back with its status; the length, lead coach and present count follow `activities`.
// - Over 200 group ids or over 400 days the call throws the coded 400.
test.describe.configure({ timeout: 600_000 })

const PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'attendance-summary-probe', 'probe.mjs')

type Query = { groupIds: string[]; from: string; to: string; named?: boolean }
type Call = { tenantId: string; organizationId: string; query: Query }
type SummarySession = {
  id: string
  groupId: string
  date: string
  startTime: string
  lengthMinutes: number
  status: string
  leadCoachPersonIds: string[]
  attendanceCount: number
  attendances?: { personId: string; status: string }[]
}
type ProbeResult = {
  registered: boolean
  results: { ok: boolean; sessions: SummarySession[] | null; status: number | null; code: string | null }[]
}

function runProbe(calls: Call[]): ProbeResult {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const run = spawnSync(process.execPath, [PROBE, JSON.stringify({ calls })], {
      cwd: APP_ROOT,
      env: { ...process.env, QUEUE_BASE_DIR: queueDir },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300_000,
    })
    const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (run.status !== 0 || !last.startsWith('{')) {
      throw new Error(
        `[internal] the attendance summary probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
      )
    }
    return JSON.parse(last) as ProbeResult
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

type Seeded = {
  club: Club
  scope: { tenantId: string; organizationId: string }
  groupId: string
  participants: string[]
  sessionIds: string[]
}

/** The fixed club-zone days and times the series' first three sessions are moved to. */
const DAYS = [
  { date: '2026-03-02', start: '17:00', end: '18:30' },
  { date: '2026-03-09', start: '16:00', end: '17:15' },
  { date: '2026-03-16', start: '17:00', end: '18:30' },
]

async function seedClub(request: APIRequestContext, label: string): Promise<Seeded> {
  const club = await createClub(request, `i1646-${label}`)
  const scope = { tenantId: club.tenant.tenantId, organizationId: club.tenant.organizationId }
  const admin = club.adminToken
  const sectionId = await createStructure(request, admin, 'sections', { name: `Sekcja ${label}` })
  const placeId = await createStructure(request, admin, 'places', { name: `Boisko ${label}`, kind: 'pitch' })
  const groupId = await createGroup(request, admin, { sectionId, name: `Żaki ${label}`, kind: 'team' })
  const participants = await addParticipants(request, club, groupId, 3)
  const today = calendarDate()
  const { id: activityId } = await createActivity(request, admin, {
    groupId,
    name: `Trening ${label}`,
    type: 'training',
    placeId,
    recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(today)};UNTIL=${addDays(today, 21).replace(/-/g, '')}`,
    startsOn: today,
    startTime: '17:00',
    endTime: '18:30',
  })
  const sessions = await sessionsOf(request, club, activityId)
  expect(sessions.length, 'the series has at least three sessions').toBeGreaterThanOrEqual(3)
  const sessionIds = sessions.slice(0, 3).map((session) => session.id)
  await withClient(async (client) => {
    for (const [index, id] of sessionIds.entries()) {
      const day = DAYS[index]
      await client.query(
        `update activities_occurrences
            set start_at = (($1::date + $2::time) at time zone 'Europe/Warsaw'),
                end_at = (($1::date + $3::time) at time zone 'Europe/Warsaw')
          where id = $4`,
        [day.date, day.start, day.end, id],
      )
    }
    // Every further session of the series leaves the range: it stays in the future.
  })
  return { club, scope, groupId, participants, sessionIds }
}

async function mark(seeded: Seeded, occurrenceId: string, marks: [string, 'present' | 'late' | 'absent'][]) {
  await withClient(async (client) => {
    for (const [personId, actual] of marks) {
      await client.query(
        `insert into activities_attendances (id, tenant_id, organization_id, occurrence_id, person_id, declared,
           declaration_status, source, actual, marked_by_person_id, marked_as_role, created_at, updated_at)
         values (gen_random_uuid(), $1, $2, $3, $4, 'unknown', 'final', 'staff', $5, $6, 'coach', now(), now())`,
        [seeded.scope.tenantId, seeded.scope.organizationId, occurrenceId, personId, actual, seeded.club.adminPersonId],
      )
    }
  })
}

async function setSession(occurrenceId: string, status: string, coachPersonId: string | null) {
  await withClient((client) =>
    client.query(`update activities_occurrences set status = $1, coach_person_id = $2 where id = $3`, [
      status,
      coachPersonId,
      occurrenceId,
    ]),
  )
}

test('ISSUE-1646 the attendance summary reads only the caller club and lists persons only when named', async ({
  request,
}) => {
  const clubs: Seeded[] = []
  try {
    const a = await seedClub(request, 'a')
    clubs.push(a)
    const b = await seedClub(request, 'b')
    clubs.push(b)

    const [a1, a2] = a.sessionIds
    await setSession(a1, 'done', a.club.adminPersonId)
    await setSession(a2, 'cancelled', null)
    await mark(a, a1, [
      [a.participants[0], 'present'],
      [a.participants[1], 'late'],
      [a.participants[2], 'absent'],
    ])
    const [b1, b2] = b.sessionIds
    await setSession(b1, 'done', b.club.adminPersonId)
    await mark(b, b1, [[b.participants[0], 'present']])

    const range = { from: '2026-03-01', to: '2026-03-10' }
    const tooMany = Array.from(
      { length: 201 },
      (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    )
    const probe = runProbe([
      { ...a.scope, query: { groupIds: [a.groupId], ...range } },
      { ...a.scope, query: { groupIds: [a.groupId], ...range, named: true } },
      { ...a.scope, query: { groupIds: [b.groupId], ...range, named: true } },
      { ...a.scope, query: { groupIds: [a.groupId, b.groupId], ...range } },
      { ...b.scope, query: { groupIds: [b.groupId], ...range, named: true } },
      { ...a.scope, query: { groupIds: tooMany, ...range } },
      { ...a.scope, query: { groupIds: [a.groupId], from: '2026-01-01', to: '2027-02-05' } },
    ])
    expect(probe.registered).toBe(true)
    const [plain, named, foreign, mixed, own, groupLimit, rangeLimit] = probe.results

    const expectedA = [
      {
        id: a1,
        groupId: a.groupId,
        date: '2026-03-02',
        startTime: '17:00',
        lengthMinutes: 90,
        status: 'done',
        leadCoachPersonIds: [a.club.adminPersonId],
        attendanceCount: 2,
      },
      {
        id: a2,
        groupId: a.groupId,
        date: '2026-03-09',
        startTime: '16:00',
        lengthMinutes: 75,
        status: 'cancelled',
        leadCoachPersonIds: [],
        attendanceCount: 0,
      },
    ]
    expect(plain, JSON.stringify(plain)).toMatchObject({ ok: true })
    expect(plain.sessions).toEqual(expectedA)
    for (const session of plain.sessions ?? []) expect(session).not.toHaveProperty('attendances')

    expect(named.sessions).toEqual([
      {
        ...expectedA[0],
        attendances: [
          { personId: a.participants[0], status: 'present' },
          { personId: a.participants[1], status: 'late' },
          { personId: a.participants[2], status: 'absent' },
        ].sort((x, y) => x.personId.localeCompare(y.personId)),
      },
      { ...expectedA[1], attendances: [] },
    ])

    // Club B's group ids from club A's scope: no rows, never B's.
    expect(foreign).toMatchObject({ ok: true, sessions: [] })
    expect(mixed.sessions).toEqual(expectedA)
    // Club B's own call does see its session (the data was there to leak).
    expect(own.sessions).toEqual([
      {
        id: b1,
        groupId: b.groupId,
        date: '2026-03-02',
        startTime: '17:00',
        lengthMinutes: 90,
        status: 'done',
        leadCoachPersonIds: [b.club.adminPersonId],
        attendanceCount: 1,
        attendances: [{ personId: b.participants[0], status: 'present' }],
      },
      {
        id: b2,
        groupId: b.groupId,
        date: '2026-03-09',
        startTime: '16:00',
        lengthMinutes: 75,
        status: 'planned',
        leadCoachPersonIds: [],
        attendanceCount: 0,
        attendances: [],
      },
    ])

    expect(groupLimit).toMatchObject({ ok: false, status: 400, code: 'attendance_summary_too_many_groups' })
    expect(rangeLimit).toMatchObject({ ok: false, status: 400, code: 'attendance_summary_query_invalid' })
  } finally {
    for (const seeded of clubs.reverse()) await seeded.club.cleanup()
  }
})
