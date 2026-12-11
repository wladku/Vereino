import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { APP_ROOT } from '../_fixtures/club'
import {
  createCliClub,
  operatorSession,
  pilotOf,
  removeCliClub,
  seedUsage,
  setPilotColumns,
  setStagingPilot,
  withStatus,
  zoneDay,
  type CliClub,
} from '../_fixtures/pilot-register'

// TEST-US09 (operator usage statistics spec REQ-US13, US-AC-13, DD-US12; #1397): the Monday weekly summary.
// `pilot_register init-operator-scope` registers the schedule `pilot_register:weekly-summary` of the operator
// organization; a probe process runs the worker with the payload the scheduler gives it (the app's workers never see
// the probe's private queue). With the register acting (production, or the runner's allow flag) one e-mail lists the
// counted clubs and the staging pilot, the quiet one first, with group, active accounts and trend, sessions and
// attendance; never the unmarked not counted club; the run again in the same week sends nothing; with the flag off only
// the staging pilot is listed; a payload of a club's organization, of an organization without the registration, or
// without a scope is refused and logged.
test.describe.configure({ timeout: 900_000 })

const PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'usage-weekly-probe', 'probe.mjs')
const ZONE = 'Europe/Warsaw'

type Line = {
  clubName: string
  group: string
  active7d: number | null
  trend: string | null
  sessionsHeld: number | null
  sessionsAttendance: number | null
  quiet: boolean
}
type SummaryOutput = { dispatches: Array<{ templateId: string; isoWeek: string; lines: Line[] }> }
type Step =
  | { op: 'run'; payload: unknown; env?: Record<string, string> }
  | { op: 'summary'; key: string; tenantId: string; organizationId: string }

function runProbe(steps: Step[]): { outputs: unknown[]; log: string } {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-us09-queue-'))
  try {
    const run = spawnSync(process.execPath, [PROBE, JSON.stringify({ steps })], {
      cwd: APP_ROOT,
      env: {
        ...process.env,
        QUEUE_BASE_DIR: queueDir,
        QUEUE_STRATEGY: 'local',
        QUEUE_REDIS_URL: 'redis://127.0.0.1:1',
      },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300_000,
    })
    const lines = run.stdout.trimEnd().split(/\r?\n/)
    const index = run.status === 0 ? lines.findLastIndex((line) => line.startsWith('{"failure"')) : -1
    if (index < 0)
      throw new Error(`[internal] the probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`)
    const [resultLine] = lines.splice(index, 1)
    const result = JSON.parse(resultLine) as { failure: string | null; outputs: unknown[] }
    if (result.failure) throw new Error(`[internal] the probe failed: ${result.failure}`)
    return { outputs: result.outputs, log: `${lines.join('\n')}\n${run.stderr}` }
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

/** The ISO 8601 week (`YYYY-Www`) of a calendar day. */
function isoWeekOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`)
  const thursday = new Date(date.getTime() + (3 - ((date.getUTCDay() + 6) % 7)) * 86_400_000)
  const year = thursday.getUTCFullYear()
  const firstThursday = new Date(Date.UTC(year, 0, 4))
  const week1Monday = firstThursday.getTime() - ((firstThursday.getUTCDay() + 6) % 7) * 86_400_000
  const week = Math.floor((thursday.getTime() - week1Monday) / (7 * 86_400_000)) + 1
  return `${String(year)}-W${String(week).padStart(2, '0')}`
}

/** Removes this week's summary of the operator organization (a clean slate, or to run the week again). */
async function forgetSummary(key: string, organizationId: string): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `delete from foundation_deliveries where dispatch_id in
         (select id from foundation_dispatches where idempotency_key = $1 and organization_id = $2)`,
      [key, organizationId],
    )
    await client.query('delete from foundation_dispatches where idempotency_key = $1 and organization_id = $2', [
      key,
      organizationId,
    ])
  })
}

async function summaryCount(key: string): Promise<number> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ count: string }>(
      'select count(*)::text as count from foundation_dispatches where idempotency_key = $1',
      [key],
    )
    return Number(rows[0]?.count ?? 0)
  })
}

test('TEST-US09 the operator gets one weekly summary of the counted clubs and the staging pilots', async ({
  request,
}) => {
  const { init, token: operator } = await operatorSession(request)
  const operatorScope = { tenantId: init.tenantId, organizationId: init.organizationId }
  const clubs: CliClub[] = []
  try {
    // The schedule of the operator organization, registered by `init-operator-scope` (Monday 07:00 Europe/Warsaw).
    const schedules = await withClient(async (client) => {
      const { rows } = await client.query<{ schedule_value: string; timezone: string; target_queue: string }>(
        `select schedule_value, timezone, target_queue from scheduled_jobs
          where organization_id = $1 and name = 'pilot_register:weekly-summary' and deleted_at is null`,
        [init.organizationId],
      )
      return rows
    })
    expect(schedules).toEqual([
      { schedule_value: '0 7 * * 1', timezone: 'Europe/Warsaw', target_queue: 'pilot_register-weekly-summary' },
    ])

    const label = `us09${String(Date.now()).slice(-5)}`
    const pilotClub = createCliClub(`${label}-p`)
    const quietClub = createCliClub(`${label}-q`)
    const stagingClub = createCliClub(`${label}-s`)
    const otherClub = createCliClub(`${label}-o`)
    clubs.push(pilotClub, quietClub, stagingClub, otherClub)
    const pilot = await withStatus(request, operator, await pilotOf(request, operator, pilotClub.slug), 'pilot')
    const quiet = await withStatus(request, operator, await pilotOf(request, operator, quietClub.slug), 'paid')
    const stagingRow = await pilotOf(request, operator, stagingClub.slug)
    expect((await setStagingPilot(request, operator, stagingRow, true, 'pilot on staging')).status).toBe(200)
    const other = await pilotOf(request, operator, otherClub.slug)
    const yesterday = zoneDay(ZONE, -1)
    await seedUsage(pilot.id, [
      { day: yesterday, metric: 'signins_7d.any', value: 12 },
      { day: zoneDay(ZONE, -8), metric: 'signins_7d.any', value: 10 },
      { day: yesterday, metric: 'sessions.held', value: 2 },
      { day: zoneDay(ZONE, -4), metric: 'sessions.held', value: 3 },
      { day: zoneDay(ZONE, -4), metric: 'sessions.attendance_recorded', value: 4 },
    ])
    await setPilotColumns(quiet.id, { quiet_since: zoneDay(ZONE, -3), quiet_last_notice: 0 })
    await seedUsage(stagingRow.id, [{ day: yesterday, metric: 'signins_7d.any', value: 31 }])
    await seedUsage(other.id, [{ day: yesterday, metric: 'sessions.held', value: 5 }])

    const isoWeek = isoWeekOf(yesterday)
    const key = `usage-weekly:${init.organizationId}:${isoWeek}`
    await forgetSummary(key, init.organizationId)
    const read: Step = { op: 'summary', key, ...operatorScope }
    const ours = (output: unknown) => {
      const { dispatches } = output as SummaryOutput
      return dispatches.map((dispatch) => ({
        ...dispatch,
        lines: dispatch.lines.filter((line) => line.clubName.toLowerCase().startsWith(label)),
      }))
    }

    // Production (the runner's allow flag): one e-mail, quiet first, no unmarked club; again in the week: nothing.
    const first = runProbe([{ op: 'run', payload: operatorScope }, { op: 'run', payload: operatorScope }, read])
    expect(ours(first.outputs[2])).toEqual([
      {
        templateId: 'pilot_register.usage_weekly',
        isoWeek,
        lines: [
          {
            clubName: quietClub.name,
            group: 'paid',
            active7d: null,
            trend: null,
            sessionsHeld: null,
            sessionsAttendance: null,
            quiet: true,
          },
          {
            clubName: pilotClub.name,
            group: 'pilot',
            active7d: 12,
            trend: 'up',
            sessionsHeld: 5,
            sessionsAttendance: 4,
            quiet: false,
          },
          {
            clubName: stagingClub.name,
            group: 'staging_pilot',
            active7d: 31,
            trend: null,
            sessionsHeld: null,
            sessionsAttendance: null,
            quiet: false,
          },
        ],
      },
    ])
    expect(await summaryCount(key)).toBe(1)

    // A non-production instance: only the staging pilots are listed.
    await forgetSummary(key, init.organizationId)
    const staging = runProbe([
      { op: 'run', payload: operatorScope, env: { VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: '' } },
      read,
    ])
    expect(ours(staging.outputs[1]).map((dispatch) => dispatch.lines.map((line) => line.clubName))).toEqual([
      [stagingClub.name],
    ])

    // Forged payloads: a club's organization, the operator tenant with an organization without the registration, and
    // no scope at all. Each is refused and logged; nothing is sent.
    await forgetSummary(key, init.organizationId)
    const forged = runProbe([
      { op: 'run', payload: { tenantId: pilotClub.tenantId, organizationId: pilotClub.organizationId } },
      { op: 'run', payload: { tenantId: init.tenantId, organizationId: pilotClub.organizationId } },
      { op: 'run', payload: { tenantId: null, organizationId: null } },
      read,
    ])
    expect((forged.outputs[3] as SummaryOutput).dispatches).toEqual([])
    expect(await summaryCount(key)).toBe(0)
    expect(forged.log).toContain('Scheduled job refused')
  } finally {
    for (const club of clubs) await removeCliClub(request, club)
  }
})
