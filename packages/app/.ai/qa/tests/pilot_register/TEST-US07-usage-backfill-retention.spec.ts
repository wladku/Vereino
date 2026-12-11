import { spawnSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { APP_ROOT } from '../_fixtures/club'
import {
  clubCoreCli,
  createCliClub,
  markCounted,
  operatorSession,
  pilotOf,
  removeCliClub,
  runPilotDaily,
  usageList,
  usageRowCount,
  type CliClub,
} from '../_fixtures/pilot-register'
import { usageClub, warsawDay, type UsageClub } from '../_fixtures/usage'

// TEST-US07 (operator usage statistics spec REQ-US09, REQ-US10, US-AC-09, US-AC-10, DD-US13; #1398): club A has records
// spread over 120 days (sessions held, recorded and cancelled, club events, family declarations, messages), club B none.
// `usage-backfill --days 90` stores the event metrics of each of the last 90 club days, in each club's scope, and no
// sign-in metric; a second run writes nothing. The first daily run then adds the sign-in metrics of yesterday only.
// Club B is deleted with `club_core delete-club`: its register row (ended), snapshots and usage rows stay and the usage
// list still reads them. Club A's job run on rows 25 months old prunes nothing. The club detail page that shows a
// deleted club under "Ended" comes with phase 2 (#1397); here the usage list reads the kept rows.
test.describe.configure({ timeout: 900_000 })

const EVENT_METRICS = [
  'sessions.held',
  'sessions.attendance_recorded',
  'sessions.cancelled',
  'attendance.family_declarations',
  'club_events.created',
  'messages.staff',
  'messages.family',
  'charges.issued',
  'payments.recorded',
]

type BackfillLine = {
  club: string | null
  pilotId: string | null
  skipped: string | null
  days: number
  from: string | null
  to: string | null
  written: number
  absent: string[]
  failed: string[]
  problem: string | null
}

type BackfillSummary = { status: string; days: number; clubs: number; written: number; problems: number }

/** `yarn mercato pilot_register usage-backfill --days <n>`: every club's line and the summary line. */
function usageBackfill(days: number): { lines: BackfillLine[]; summary: BackfillSummary } {
  const run = spawnSync('yarn', ['mercato', 'pilot_register', 'usage-backfill', '--days', String(days)], {
    cwd: APP_ROOT,
    env: { ...process.env, OM_LOG_DESTINATION: 'stderr' },
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 600_000,
  })
  expect(run.status, run.stderr.slice(-4000)).toBe(0)
  const json = run.stdout
    .split(/\r?\n/)
    .filter((line) => line.trim().startsWith('{'))
    .map((line) => JSON.parse(line) as Record<string, unknown>)
  const summary = json.find((line) => line.status !== undefined) as BackfillSummary | undefined
  if (!summary) throw new Error(`[internal] usage-backfill printed no summary: ${run.stdout.slice(-4000)}`)
  return { lines: json.filter((line) => line.status === undefined) as BackfillLine[], summary }
}

function lineOf(lines: BackfillLine[], pilotId: string): BackfillLine {
  const line = lines.find((entry) => entry.pilotId === pilotId)
  if (!line) throw new Error(`[internal] no usage-backfill line for ${pilotId}: ${JSON.stringify(lines)}`)
  return line
}

/** metric → { day → value } of a register row. */
async function rowsByMetric(pilotId: string): Promise<Map<string, Map<string, number>>> {
  return withClient(async (client) => {
    const result = await client.query<{ metric: string; day: string; value: number }>(
      `select metric, to_char(day, 'YYYY-MM-DD') as day, value from pilot_register_usage_days where pilot_id = $1`,
      [pilotId],
    )
    const byMetric = new Map<string, Map<string, number>>()
    for (const row of result.rows) {
      const days = byMetric.get(row.metric) ?? new Map<string, number>()
      days.set(row.day, row.value)
      byMetric.set(row.metric, days)
    }
    return byMetric
  })
}

/** The stored value of `metric` on `day`, or undefined. */
function valueOn(stored: Map<string, Map<string, number>>, metric: string, day: string): number | undefined {
  return stored.get(metric)?.get(day)
}

function sumOf(days: Map<string, number> | undefined): number {
  return [...(days?.values() ?? [])].reduce((sum, value) => sum + value, 0)
}

/** Club A's records spread over 120 days; returns the counts the backfill must find. */
async function spreadRecords(
  usage: UsageClub,
): Promise<{ clubEvents: number; messages: number; declarations: number }> {
  const { tenantId, organizationId } = usage.scope
  return withClient(async (client) => {
    const at = (day: string, time = '12:00') =>
      client.query(`select (($1::date + $2::time) at time zone 'Europe/Warsaw') as at`, [day, time])
    // Every session of the club out of the window first, then four of them on chosen days.
    await client.query(
      `update activities_occurrences set start_at = start_at + interval '400 days', end_at = end_at + interval '400 days'
        where tenant_id = $1 and organization_id = $2`,
      [tenantId, organizationId],
    )
    const sessions = await client.query<{ id: string }>(
      `select id from activities_occurrences where activity_id = $1 and deleted_at is null order by start_at limit 4`,
      [usage.seeded.refs.activity],
    )
    expect(sessions.rows).toHaveLength(4)
    const placed: Array<[number, string]> = [
      [3, 'done'],
      [45, 'planned'],
      [89, 'cancelled'],
      [110, 'done'],
    ]
    for (const [index, [daysBack, status]] of placed.entries()) {
      const start = (await at(warsawDay(daysBack), '17:00')).rows[0].at
      await client.query(
        `update activities_occurrences set start_at = $1, end_at = $1::timestamptz + interval '90 minutes', status = $2
          where id = $3`,
        [start, status, sessions.rows[index].id],
      )
    }
    const day60 = (await at(warsawDay(60))).rows[0].at
    const clubEvents = await client.query(
      `update activities_club_events set created_at = $1 where tenant_id = $2 and organization_id = $3 and deleted_at is null`,
      [day60, tenantId, organizationId],
    )
    const day20 = (await at(warsawDay(20))).rows[0].at
    const messages = await client.query(
      `update communication_thread_messages set created_at = $1
        where tenant_id = $2 and organization_id = $3 and kind = 'message'`,
      [day20, tenantId, organizationId],
    )
    const day30 = (await at(warsawDay(30))).rows[0].at
    const declarations = await client.query(
      `update activities_attendances set declared_at = $1
        where tenant_id = $2 and organization_id = $3 and deleted_at is null and declared_at is not null
          and source <> 'staff'`,
      [day30, tenantId, organizationId],
    )
    // No fee in this club: the payment metrics are stored as 0.
    const charges = await client.query<{ count: string }>(
      `select count(*) as count from payments_charges where tenant_id = $1 and organization_id = $2`,
      [tenantId, organizationId],
    )
    expect(Number(charges.rows[0].count)).toBe(0)
    return {
      clubEvents: clubEvents.rowCount ?? 0,
      messages: messages.rowCount ?? 0,
      declarations: declarations.rowCount ?? 0,
    }
  })
}

async function waitForRow(organizationId: string): Promise<void> {
  await expect
    .poll(
      () =>
        withClient(async (client) => {
          const result = await client.query<{ count: string }>(
            'select count(*) as count from pilot_register_pilots where club_organization_id = $1',
            [organizationId],
          )
          return Number(result.rows[0].count)
        }),
      { timeout: 60_000 },
    )
    .toBe(1)
}

async function snapshotCount(pilotId: string): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query<{ count: string }>(
      'select count(*) as count from pilot_register_snapshots where pilot_id = $1',
      [pilotId],
    )
    return Number(result.rows[0].count)
  })
}

test('TEST-US07 usage backfill fills 90 days once and a deleted club keeps its usage rows', async ({ request }) => {
  let usage: UsageClub | null = null
  let deleted: CliClub | null = null
  try {
    usage = await usageClub(request, 'A', true)
    const expected = await spreadRecords(usage)
    deleted = createCliClub('us07b')
    await waitForRow(deleted.organizationId)
    // Its daily job is not due, so no sweep stores rows of its own meanwhile.
    await withClient((client) =>
      client.query(
        `update foundation_club_jobs set next_due_at = now() + interval '30 days' where tenant_id = $1 and organization_id = $2`,
        [deleted?.tenantId, deleted?.organizationId],
      ),
    )
    const { token: operator } = await operatorSession(request)
    const rowB = await markCounted(request, operator, await pilotOf(request, operator, deleted.slug))
    const pilotA = usage.pilotId
    const pilotB = rowB.id

    // First backfill: 90 days of every event metric for both clubs, no rolling metric.
    const first = usageBackfill(90)
    expect(first.summary).toMatchObject({ status: 'done', days: 90, problems: 0 })
    for (const pilotId of [pilotA, pilotB]) {
      expect(lineOf(first.lines, pilotId)).toMatchObject({
        skipped: null,
        days: 90,
        from: warsawDay(90),
        to: warsawDay(1),
        written: 90 * EVENT_METRICS.length,
        absent: [],
        failed: [],
        problem: null,
      })
    }
    expect(lineOf(first.lines, pilotB).club).toBe(deleted.slug)
    const stored = await rowsByMetric(pilotA)
    expect([...stored.keys()].sort()).toEqual([...EVENT_METRICS].sort())
    for (const metric of EVENT_METRICS) {
      const days = stored.get(metric) ?? new Map<string, number>()
      expect(days.size, metric).toBe(90)
      expect(days.has(warsawDay(91)), metric).toBe(false)
      expect(days.has(warsawDay(0)), metric).toBe(false)
    }
    expect(valueOn(stored, 'sessions.held', warsawDay(3))).toBe(1)
    expect(valueOn(stored, 'sessions.attendance_recorded', warsawDay(3))).toBe(1)
    expect(valueOn(stored, 'sessions.held', warsawDay(45))).toBe(1)
    expect(valueOn(stored, 'sessions.attendance_recorded', warsawDay(45))).toBe(0)
    expect(valueOn(stored, 'sessions.cancelled', warsawDay(89))).toBe(1)
    // The session 110 days ago lies outside the 90 days.
    expect(sumOf(stored.get('sessions.held'))).toBe(2)
    expect(sumOf(stored.get('sessions.attendance_recorded'))).toBe(1)
    expect(sumOf(stored.get('sessions.cancelled'))).toBe(1)
    expect(valueOn(stored, 'club_events.created', warsawDay(60))).toBe(expected.clubEvents)
    expect(sumOf(stored.get('club_events.created'))).toBe(expected.clubEvents)
    expect(
      (valueOn(stored, 'messages.staff', warsawDay(20)) ?? 0) +
        (valueOn(stored, 'messages.family', warsawDay(20)) ?? 0),
    ).toBe(expected.messages)
    expect(sumOf(stored.get('messages.staff')) + sumOf(stored.get('messages.family'))).toBe(expected.messages)
    expect(sumOf(stored.get('attendance.family_declarations'))).toBe(expected.declarations)
    expect(sumOf(stored.get('charges.issued'))).toBe(0)
    expect(await usageRowCount(pilotB)).toBe(90 * EVENT_METRICS.length)

    // A second backfill writes nothing.
    const countA = await usageRowCount(pilotA)
    const second = usageBackfill(90)
    expect(second.summary).toMatchObject({ status: 'done', written: 0, problems: 0 })
    for (const pilotId of [pilotA, pilotB]) {
      expect(lineOf(second.lines, pilotId)).toMatchObject({ skipped: 'nothing_to_count', days: 0, written: 0 })
    }
    expect(await usageRowCount(pilotA)).toBe(countA)

    // The first daily run adds the sign-in metrics of yesterday only.
    const daily = runPilotDaily({ ...usage.scope, slug: '', name: '', email: '', adminUserId: usage.club.adminUserId })
    expect(daily.usage, JSON.stringify(daily.usage)).toMatchObject({ done: true, problem: null })
    const afterDaily = await rowsByMetric(pilotA)
    const rolling = [...afterDaily.entries()].filter(([metric]) => !EVENT_METRICS.includes(metric))
    expect(rolling.length).toBeGreaterThan(0)
    for (const [metric, days] of rolling) expect([...days.keys()], metric).toEqual([warsawDay(1)])

    // Club B is deleted: its register row (ended), snapshots and usage rows stay, and the usage list reads them.
    const snapshotsB = await snapshotCount(pilotB)
    expect(clubCoreCli(['offboard-club', '--slug', deleted.slug]).output).toMatchObject({ status: 'offboarded' })
    await withClient((client) =>
      client.query(
        `update club_core_club_settings set offboarding_delete_after = now() - interval '1 minute' where tenant_id = $1`,
        [deleted?.tenantId],
      ),
    )
    const deletion = clubCoreCli(['delete-club', '--slug', deleted.slug, '--confirm', deleted.slug])
    expect(deletion.exitCode, `${JSON.stringify(deletion.output)} ${deletion.stderr}`).toBe(0)
    expect(deletion.output).toMatchObject({ status: 'deleted' })
    const ended = await pilotOf(request, operator, deleted.slug)
    expect(ended).toMatchObject({ id: pilotB, status: 'ended' })
    expect(ended.clubDeletedAt).toBeTruthy()
    expect(await usageRowCount(pilotB)).toBe(90 * EVENT_METRICS.length)
    expect(await snapshotCount(pilotB)).toBe(snapshotsB)
    const listed = await usageList(request, operator, `q=${encodeURIComponent(deleted.slug)}`)
    const item = listed.items.find((entry) => entry.pilotId === pilotB)
    expect(item, JSON.stringify(listed)).toMatchObject({ status: 'ended', latestDay: warsawDay(1), sessionsHeld7d: 0 })
    // A later backfill no longer lists the deleted club (its job state went with it) and keeps its rows.
    const third = usageBackfill(90)
    expect(third.lines.some((line) => line.pilotId === pilotB)).toBe(false)
    expect(await usageRowCount(pilotB)).toBe(90 * EVENT_METRICS.length)

    // 25 months later: club A's rows, moved back 760 days, survive its daily job (no pruning).
    const total = await usageRowCount(pilotA)
    await withClient((client) =>
      client.query('update pilot_register_usage_days set day = day - 760 where pilot_id = $1', [pilotA]),
    )
    const later = runPilotDaily({ ...usage.scope, slug: '', name: '', email: '', adminUserId: usage.club.adminUserId })
    expect(later.usage, JSON.stringify(later.usage)).toMatchObject({ done: true, problem: null })
    const old = await withClient(async (client) => {
      const result = await client.query<{ count: string }>(
        'select count(*) as count from pilot_register_usage_days where pilot_id = $1 and day < $2::date',
        [pilotA, warsawDay(700)],
      )
      return Number(result.rows[0].count)
    })
    expect(old).toBe(total)
    expect(await usageRowCount(pilotA)).toBeGreaterThan(total)
  } finally {
    if (usage) await usage.club.cleanup()
    if (deleted) await removeCliClub(request, deleted)
  }
})
