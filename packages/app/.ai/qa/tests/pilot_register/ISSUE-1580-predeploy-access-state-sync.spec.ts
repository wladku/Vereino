import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { APP_ROOT, calendarDate } from '../_fixtures/club'
import {
  clubCoreCli,
  createCliClub,
  markCounted,
  operatorSession,
  pilotOf,
  pilotWrite,
  reminderDeliveries,
  removeCliClub,
  runPilotDaily,
  startEndingIn,
  type CliClub,
} from '../_fixtures/pilot-register'

// ISSUE-1580 (club access state spec DD-AS07, *Rollout* 1; follow-up of #1529): the pre-deploy step
// (`scripts/vereino-predeploy.sh`) runs the club access state rollout sync itself, so nobody has to remember the
// command. A counted club whose register row has no access state yet (the state right after the deploy that adds the
// table) gets its row from the script's own step; a second deploy and the next daily run send no notice twice. The step
// is skipped on an instance without the pilot register (`VEREINO_OPERATOR_*` unset) and a failed sync only warns.
test.describe.configure({ timeout: 300_000 })

const ZONE = 'Europe/Warsaw'
const REPO_ROOT = path.join(APP_ROOT, '..', '..')
const SYNC_LINE = 'yarn mercato pilot_register access-state sync'

/** The pre-deploy script's access state step (its `if` … `fi` block), narrowed to one club with `--tenant --org`. */
function predeployStep(club: Pick<CliClub, 'tenantId' | 'organizationId'>): string {
  const lines = fs.readFileSync(path.join(REPO_ROOT, 'scripts', 'vereino-predeploy.sh'), 'utf8').split('\n')
  const start = lines.findIndex((line) => line.startsWith('if [ -n "${VEREINO_OPERATOR_TENANT_ID:-}" ]'))
  const end = lines.findIndex((line, index) => index > start && line === 'fi')
  expect(start, 'the pre-deploy step guards the sync on VEREINO_OPERATOR_TENANT_ID').toBeGreaterThan(-1)
  expect(end).toBeGreaterThan(start)
  const block = lines.slice(start, end + 1).join('\n')
  expect(block).toContain(`${SYNC_LINE} \\`)
  return block.replace(SYNC_LINE, `${SYNC_LINE} --tenant ${club.tenantId} --org ${club.organizationId}`)
}

/** Runs the step the way the pre-deploy script does (`sh`, repository root); its exit code and output. */
function runStep(
  club: Pick<CliClub, 'tenantId' | 'organizationId'>,
  env: Record<string, string | undefined> = {},
): { exitCode: number | null; output: Record<string, unknown> | null; stdout: string; stderr: string } {
  const run = spawnSync('sh', ['-c', `set -eu\n${predeployStep(club)}`], {
    cwd: REPO_ROOT,
    env: { ...process.env, OM_LOG_DESTINATION: 'stderr', ...env },
    encoding: 'utf8',
    timeout: 240_000,
  })
  const json = run.stdout
    .split(/\r?\n/)
    .filter((line) => line.trim().startsWith('{'))
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .pop()
  return { exitCode: run.status, output: json ?? null, stdout: run.stdout, stderr: run.stderr.slice(-4000) }
}

async function stateRows(club: CliClub): Promise<{ status: string; term_ends_on: string | null }[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ status: string; term_ends_on: string | null }>(
      `select status, to_char(term_ends_on, 'YYYY-MM-DD') as term_ends_on
         from club_core_access_states
        where tenant_id = $1 and organization_id = $2 and deleted_at is null`,
      [club.tenantId, club.organizationId],
    )
    return rows
  })
}

test('ISSUE-1580 the pre-deploy step writes every counted club’s access state once, without a second notice', async ({
  request,
}) => {
  const { token: operator } = await operatorSession(request)
  const clubs: CliClub[] = []
  try {
    const club = createCliClub('i1580')
    clubs.push(club)

    // A counted club whose 1-month pilot ends in 20–28 days: inside the 30-day reminder window.
    const counted = await markCounted(request, operator, await pilotOf(request, operator, club.slug))
    const today = calendarDate(0, ZONE)
    const started = await pilotWrite(request, operator, counted.id, '', {
      updatedAt: counted.updatedAt,
      startDate: startEndingIn(today, 20, 28),
      lengthMonths: 1,
      reason: 'a pilot ending soon for the rollout test',
    })
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    const endDate = String(started.body?.endDate)

    // Before the rollout: the register row exists, the club has no access state and no notice went out.
    const cleared = clubCoreCli(['access-state', 'clear', '--slug', club.slug])
    expect(cleared.exitCode, cleared.stderr).toBe(0)
    expect(await stateRows(club)).toEqual([])
    expect(await reminderDeliveries(counted.id)).toEqual([])

    // The deploy's step writes the state and sends the due 30-day notice to the club administrator.
    const first = runStep(club)
    expect(first.exitCode, first.stderr).toBe(0)
    expect(first.output).toEqual({ status: 'done', clubs: 1, withState: 1, failed: [] })
    expect(await stateRows(club)).toEqual([{ status: 'trial', term_ends_on: endDate }])
    const key30 = `pilot:${club.organizationId}:${endDate}:30`
    const sent = await reminderDeliveries(counted.id)
    expect(sent.filter((row) => row.idempotency_key === key30).map((row) => row.channel)).toEqual(['email', 'in_app'])

    // The next deploy, then the next daily run: the same state, and the club's notice is not sent again.
    const second = runStep(club)
    expect(second.exitCode, second.stderr).toBe(0)
    expect(second.output).toEqual({ status: 'done', clubs: 1, withState: 1, failed: [] })
    expect(await reminderDeliveries(counted.id)).toEqual(sent)
    const daily = runPilotDaily(club)
    expect(daily).toMatchObject({ status: 'ok', sync: { done: true, hasState: true, notices: [] } })
    const afterDaily = await reminderDeliveries(counted.id)
    expect(afterDaily.filter((row) => row.idempotency_key === key30)).toEqual(
      sent.filter((row) => row.idempotency_key === key30),
    )
    // The daily run moved the club to Deciding; the state follows.
    const afterDailyState = await stateRows(club)
    expect(afterDailyState).toEqual([{ status: 'deciding', term_ends_on: endDate }])

    // No pilot register on the instance: the step is skipped and the deploy goes on.
    const unset = runStep(club, { VEREINO_OPERATOR_TENANT_ID: '' })
    expect(unset.exitCode, unset.stderr).toBe(0)
    expect(unset.output).toBeNull()
    expect(unset.stdout).toContain('club access state sync skipped')

    // A failing sync (an operator scope the directory does not know) only warns; the deploy goes on.
    const broken = runStep(club, { VEREINO_OPERATOR_TENANT_ID: '00000000-0000-4000-8000-000000000000' })
    expect(broken.exitCode, broken.stderr).toBe(0)
    expect(broken.stderr).toContain('club access state sync failed')
    expect(await stateRows(club)).toEqual(afterDailyState)
  } finally {
    for (const club of clubs) await removeCliClub(request, club)
  }
})
