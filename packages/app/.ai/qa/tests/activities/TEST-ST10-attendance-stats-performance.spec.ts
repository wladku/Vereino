import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, weekdayOf } from '../_fixtures/activities'
import { familyFor, oneOff } from '../_fixtures/attendance'
import { setSeason } from '../_fixtures/attendance-stats'
import { birthDateTurning, calendarDate, call, createClub, createPerson } from '../_fixtures/club'
import { addMembership, createGroup, createSeason } from '../_fixtures/groups'

// Attendance statistics spec (E51, D-068; `.ai/specs/implemented/2026-12-17-vereino-coach-attendance-statistics.md` phase 2,
// #1706): TEST-ST10 — the on-the-fly reads stay within budget for a big coach (DD-ST01, Q-ST07). The TEST-008 family's
// coach of Żaki coaches 15 groups of 25 children with 3 trainings a week for a full season (40 weeks): 1 800 settled
// trainings and 45 000 attendance marks. `GET overview` and `GET groups/{id}` each answer within 500 ms (p95 over 5
// calls after one warm-up call) on the CI database. The bulk rows are copied from API-made templates in SQL, so the
// setup takes seconds, not hours. Then 190 more groups take the administrator's reach above 200: `GET groups` answers
// 422 `attendance_stats_too_many_groups` naming `sectionId` with the sections, and a section filter answers again.
test.describe.configure({ timeout: 600_000 })

const GROUPS = 15
const CHILDREN = 25
const SEASON_DAYS = 280
const BUDGET_MS = 500
const CALLS = 5

/** The p95 of `CALLS` timed reads after one warm-up read (with five calls: the slowest). */
async function p95(request: APIRequestContext, token: string, path: string): Promise<{ p95: number; body: unknown }> {
  const warm = await call(request, 'GET', path, token)
  expect(warm.status, JSON.stringify(warm.body)).toBe(200)
  const times: number[] = []
  for (let index = 0; index < CALLS; index += 1) {
    const started = performance.now()
    const answer = await call(request, 'GET', path, token)
    times.push(performance.now() - started)
    expect(answer.status).toBe(200)
  }
  times.sort((a, b) => a - b)
  return { p95: times[Math.ceil(0.95 * times.length) - 1], body: warm.body }
}

test('TEST-ST10 the Start card and a group view of a coach with 15 groups of 25 children answer within 500 ms', async ({
  request,
}, testInfo) => {
  test.setTimeout(600_000)
  const club = await createClub(request, 'test-st10')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const T = calendarDate()
    const seasonFrom = addDays(T, -SEASON_DAYS)

    // --- Templates through the API: 14 more groups the coach coaches, the season, 25 children, one training ---
    const season = await createSeason(request, admin, {
      name: 'Sezon ST10',
      startsOn: seasonFrom,
      endsOn: addDays(T, 60),
    })
    const groups = [family.zaki]
    for (let index = 1; index < GROUPS; index += 1) {
      const groupId = await createGroup(request, admin, {
        sectionId: family.academy,
        name: `Grupa ST10 ${String(index).padStart(2, '0')}`,
        kind: 'team',
      })
      await addMembership(request, admin, {
        groupId,
        personId: family.coach.personId,
        role: 'coach',
        validFrom: seasonFrom,
      })
      groups.push(groupId)
    }
    for (const groupId of groups) await setSeason(groupId, season)
    const children: string[] = []
    for (let index = 0; index < CHILDREN; index += 1) {
      children.push(
        await createPerson(request, admin, {
          firstName: `Dziecko${String(index)}`,
          lastName: 'Wydajność',
          birthDate: birthDateTurning(10),
        }),
      )
    }
    const template = await addMembership(request, admin, {
      groupId: family.zaki,
      personId: children[0],
      role: 'participant',
      validFrom: seasonFrom,
    })
    const training = await oneOff(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening ST10',
      type: 'training',
      weekday: weekdayOf(addDays(T, 3)),
      fromDaysAhead: 3,
      start: '17:00',
      end: '18:30',
    })

    // --- The bulk, copied in SQL: memberships, one training activity per group, 3 sessions a week, the marks ---
    const counts = await withClient(async (client) => {
      await client.query(
        `insert into groups_memberships
         select (jsonb_populate_record(null::groups_memberships,
                   to_jsonb(m) || jsonb_build_object('id', gen_random_uuid(), 'group_id', g, 'person_id', p))).*
           from groups_memberships m, unnest($2::uuid[]) g, unnest($3::uuid[]) p
          where m.id = $1 and not (g = m.group_id and p = m.person_id)`,
        [template, groups, children],
      )
      const activities = await client.query<{ id: string }>(
        `insert into activities_activities
         select (jsonb_populate_record(null::activities_activities,
                   to_jsonb(a) || jsonb_build_object('id', gen_random_uuid(), 'group_id', g))).*
           from activities_activities a, unnest($2::uuid[]) g
          where a.id = $1
         returning id`,
        [training.activityId, groups.slice(1)],
      )
      const activityIds = [training.activityId, ...activities.rows.map((row) => row.id)]
      await client.query(
        `insert into activities_occurrences
         select (jsonb_populate_record(null::activities_occurrences,
                   to_jsonb(o) || jsonb_build_object(
                     'id', gen_random_uuid(), 'activity_id', a.id, 'group_id', a.group_id, 'status', 'done',
                     'occurrence_date', d::date,
                     'start_at', (d::date + '17:00'::time) at time zone 'Europe/Warsaw',
                     'end_at', (d::date + '18:30'::time) at time zone 'Europe/Warsaw'))).*
           from activities_occurrences o,
                (select id, group_id from activities_activities where id = any($2::uuid[])) a,
                generate_series($3::date, $4::date, interval '1 day') d
          where o.id = $1 and extract(isodow from d) in (1, 3, 5)`,
        [training.session.id, activityIds, seasonFrom, addDays(T, -1)],
      )
      await client.query(
        `insert into activities_attendances (id, tenant_id, organization_id, occurrence_id, person_id, declared,
           declaration_status, declared_at, source, actual, marked_by_person_id, marked_as_role, created_at, updated_at)
         select gen_random_uuid(), o.tenant_id, o.organization_id, o.id, p, 'unknown', 'final', null, 'staff',
                case when random() < 0.8 then 'present' when random() < 0.5 then 'late' else 'absent' end,
                $2, 'coach', now(), now()
           from activities_occurrences o, unnest($3::uuid[]) p
          where o.activity_id = any($1::uuid[]) and o.status = 'done' and o.deleted_at is null`,
        [activityIds, club.adminPersonId, children],
      )
      const sessions = await client.query<{ count: string }>(
        `select count(*) from activities_occurrences where activity_id = any($1::uuid[]) and status = 'done'`,
        [activityIds],
      )
      const marks = await client.query<{ count: string }>(
        `select count(*) from activities_attendances a join activities_occurrences o on o.id = a.occurrence_id
          where o.activity_id = any($1::uuid[])`,
        [activityIds],
      )
      await client.query('analyze activities_occurrences, activities_attendances, groups_memberships')
      return { sessions: Number(sessions.rows[0].count), marks: Number(marks.rows[0].count) }
    })
    expect(counts.sessions).toBeGreaterThanOrEqual(GROUPS * 118)
    expect(counts.marks).toBe(counts.sessions * CHILDREN)

    // --- The budget ---
    const overview = await p95(request, family.coach.token, '/api/activities/attendance-stats/overview')
    const card = overview.body as { groups: number; season: { counted: number } }
    expect(card.groups).toBe(GROUPS)
    expect(card.season.counted).toBe(counts.marks)
    const groupView = await p95(request, family.coach.token, `/api/activities/attendance-stats/groups/${family.zaki}`)
    const view = groupView.body as { children: unknown[]; season: { counted: number } }
    // The 25 children, besides the family's own participants of Żaki (no marks).
    expect(view.children.length).toBeGreaterThanOrEqual(CHILDREN)
    expect(view.season.counted).toBe(counts.marks / GROUPS)
    const list = await p95(request, admin, '/api/activities/attendance-stats/groups')
    testInfo.annotations.push({
      type: 'TEST-ST10',
      description: `${String(counts.marks)} marks; p95 overview ${overview.p95.toFixed(0)} ms, group view ${groupView.p95.toFixed(0)} ms, staff list ${list.p95.toFixed(0)} ms`,
    })
    console.log(testInfo.annotations.at(-1)?.description)
    expect(overview.p95, 'GET overview p95').toBeLessThan(BUDGET_MS)
    expect(groupView.p95, 'GET groups/{id} p95').toBeLessThan(BUDGET_MS)

    // --- Above 200 groups the administrator picks a section ---
    await withClient((client) =>
      client.query(
        `insert into groups_groups
         select (jsonb_populate_record(null::groups_groups,
                   to_jsonb(g) || jsonb_build_object('id', gen_random_uuid(), 'name', 'Kopia ST10 ' || n))).*
           from groups_groups g, generate_series(1, 190) n
          where g.id = $1`,
        [groups[1]],
      ),
    )
    const tooMany = await call<{ code?: string; field?: string; sections?: { id: string }[] }>(
      request,
      'GET',
      '/api/activities/attendance-stats/groups',
      admin,
    )
    expect(tooMany.status, JSON.stringify(tooMany.body)).toBe(422)
    expect(tooMany.body).toMatchObject({ code: 'attendance_stats_too_many_groups', field: 'sectionId' })
    expect(tooMany.body?.sections?.map((section) => section.id).sort()).toEqual([family.academy, family.pool].sort())
    const pool = await call<{ items: { groupId: string }[] }>(
      request,
      'GET',
      `/api/activities/attendance-stats/groups?sectionId=${family.pool}`,
      admin,
    )
    expect(pool.status, JSON.stringify(pool.body)).toBe(200)
    expect(pool.body?.items.map((row) => row.groupId)).toEqual([family.poolGroup])
  } finally {
    await club.cleanup()
  }
})
