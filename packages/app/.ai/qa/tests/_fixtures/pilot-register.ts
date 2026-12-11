// Fixtures of the pilot register tests (pilot register spec *Integration Coverage*, phase 1; #993): the operator scope
// the runner configures (`VEREINO_OPERATOR_*`, created here with `pilot_register init-operator-scope`), the operator's
// token, clubs created the way production creates them (`club_core create-club`, whose `club_core.club.created`
// subscriber runs in the CLI process), the club administrator's sign-in and the register row of a club; phase 2 (#994):
// the size tiers, a club's monthly snapshots and one run of its daily job.
import { spawnSync } from 'node:child_process'
import { expect, type APIRequestContext } from '@playwright/test'
import { deleteOrganizationIfExists, deleteUserIfExists } from '@open-mercato/core/helpers/integration/authFixtures'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { getAuthToken } from './auth'
import { APP_ROOT, call, mercato, uniqueSuffix } from './club'

export const OPERATOR_EMAIL = 'pilot-operator@example.org'

export type OperatorInit = {
  status: 'created' | 'exists'
  tenantId: string
  organizationId: string
  configured: boolean
  role: string
  user: { id: string; created: boolean } | null
}

/** `pilot_register init-operator-scope` with the operator's e-mail (idempotent); another e-mail and locale on demand. */
export function initOperator(email: string = OPERATOR_EMAIL, locale: 'en' | 'pl' = 'en'): OperatorInit {
  const result = mercato(['pilot_register', 'init-operator-scope', '--email', email, '--locale', locale])
  return result as OperatorInit
}

/** Removes an operator user created by `initOperator` with another e-mail. */
export async function removeOperatorUser(request: APIRequestContext, userId: string): Promise<void> {
  const superToken = await getAuthToken(request, 'superadmin')
  await deleteUserIfExists(request, superToken, userId)
}

/** Sets a fresh password for `userId` as the platform superadmin (what an invitation link does) and signs in. */
export async function signInWithNewPassword(
  request: APIRequestContext,
  userId: string,
  email: string,
): Promise<{ token: string; password: string }> {
  const superToken = await getAuthToken(request, 'superadmin')
  const password = `Vereino-${uniqueSuffix()}-Aa1!`
  const reset = await call(request, 'PUT', '/api/auth/users', superToken, { data: { id: userId, password } })
  expect(reset.status, `PUT /api/auth/users ${JSON.stringify(reset.body)}`).toBe(200)
  return { token: await getAuthToken(request, email, password), password }
}

/** The operator scope (created once) and a fresh operator token. */
export async function operatorSession(
  request: APIRequestContext,
): Promise<{ init: OperatorInit; token: string; password: string }> {
  const init = initOperator()
  expect(init.configured, 'the runner configures VEREINO_OPERATOR_*').toBe(true)
  expect(init.user?.id).toBeTruthy()
  const signedIn = await signInWithNewPassword(request, String(init.user?.id), OPERATOR_EMAIL)
  return { init, ...signedIn }
}

export type CliClub = {
  slug: string
  name: string
  email: string
  tenantId: string
  organizationId: string
  adminUserId: string
}

/** `yarn mercato club_core <args>`: the exit code and the JSON line with a `status` it printed. */
export function clubCoreCli(
  args: string[],
  env: Record<string, string> = {},
): { exitCode: number | null; output: Record<string, unknown> | null; stderr: string } {
  const run = spawnSync('yarn', ['mercato', 'club_core', ...args], {
    cwd: APP_ROOT,
    env: {
      ...process.env,
      OM_LOG_DESTINATION: 'stderr',
      VAULT_ADMIN_TOKEN: process.env.VEREINO_QA_VAULT_ADMIN_TOKEN ?? '',
      ...env,
    },
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 300_000,
  })
  const output = run.stdout
    .split(/\r?\n/)
    .filter((entry) => entry.trim().startsWith('{'))
    .map((entry) => {
      try {
        return JSON.parse(entry) as Record<string, unknown>
      } catch {
        return null
      }
    })
    .reverse()
    .find((entry) => entry !== null && typeof entry.status === 'string')
  return { exitCode: run.status, output: output ?? null, stderr: run.stderr.slice(-4000) }
}

/** A club created by `club_core create-club`, as the operator creates one. */
export function createCliClub(label: string): CliClub {
  const suffix = uniqueSuffix()
  const slug = `${label}-${suffix}`.toLowerCase().slice(0, 40)
  const name = `${label.toUpperCase()} ${suffix}`
  const email = `${label}-${suffix}@example.org`.toLowerCase()
  const created = clubCoreCli([
    'create-club',
    '--slug',
    slug,
    '--name',
    name,
    '--admin-email',
    email,
    '--admin-first-name',
    'Ada',
    '--admin-last-name',
    'Admin',
    '--timezone',
    'Europe/Warsaw',
    '--locale',
    'pl',
  ])
  expect(created.exitCode, JSON.stringify(created.output)).toBe(0)
  const output = created.output as { tenantId: string; organizationId: string; adminUserId: string }
  return {
    slug,
    name,
    email,
    tenantId: output.tenantId,
    organizationId: output.organizationId,
    adminUserId: output.adminUserId,
  }
}

/** Removes a club created by `createCliClub` (its administrator, organization and tenant). */
export async function removeCliClub(request: APIRequestContext, club: CliClub): Promise<void> {
  const superToken = await getAuthToken(request, 'superadmin')
  await deleteUserIfExists(request, superToken, club.adminUserId)
  await deleteOrganizationIfExists(request, superToken, club.organizationId)
  await call(request, 'DELETE', '/api/directory/tenants', superToken, { data: { id: club.tenantId } }).catch(
    () => undefined,
  )
}

export type PilotRow = {
  id: string
  clubOrganizationId: string
  clubName: string
  clubSlug: string | null
  counted: boolean
  status: string
  startDate: string | null
  lengthMonths: number
  endDate: string | null
  daysLeft: number | null
  firstPaidMonth: string | null
  priceGuaranteedUntil: string | null
  agreedTierLabel: string | null
  clubDeletedAt: string | null
  updatedAt: string
  note?: string | null
}

export type PilotHistoryEntry = {
  id: string
  action: string
  actor: string | null
  reason: string | null
  changes: { field: string; before: unknown; after: unknown }[]
}

/** The register row of the club with `slug` (every row, counted or not). */
export async function pilotOf(request: APIRequestContext, token: string, slug: string): Promise<PilotRow> {
  const list = await call<{ items: PilotRow[] }>(
    request,
    'GET',
    `/api/pilot_register/pilots?counted=all&q=${encodeURIComponent(slug)}`,
    token,
  )
  expect(list.status, JSON.stringify(list.body)).toBe(200)
  const row = list.body?.items.find((item) => item.clubSlug === slug)
  expect(row, `register row of ${slug}`).toBeTruthy()
  return row as PilotRow
}

export async function historyOf(request: APIRequestContext, token: string, id: string): Promise<PilotHistoryEntry[]> {
  const history = await call<{ items: PilotHistoryEntry[] }>(
    request,
    'GET',
    `/api/pilot_register/pilots/${id}/history`,
    token,
  )
  expect(history.status, JSON.stringify(history.body)).toBe(200)
  return history.body?.items ?? []
}

/** The operator marks a row counted (as a test of a counted row needs on a non-production run). */
export async function markCounted(request: APIRequestContext, token: string, row: PilotRow): Promise<PilotRow> {
  const result = await call<PilotRow>(request, 'PUT', `/api/pilot_register/pilots/${row.id}`, token, {
    data: { updatedAt: row.updatedAt, counted: true, reason: 'counted for the test' },
  })
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body as PilotRow
}

// ---------------------------------------------------------------------------------------------------------------------
// Phase 3 (#995): the daily job, the reminders and the club administrator's view

/** The end of a pilot of `months` from `start`, the way the register computes it (the day before, clamped). */
export function pilotEnd(start: string, months: number): string {
  const [year, month, day] = start.split('-').map(Number)
  const index = year * 12 + (month - 1) + months
  const targetYear = Math.floor(index / 12)
  const targetMonth = (index % 12) + 1
  const last = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate()
  const endDay = day > last ? last : day - 1
  return new Date(Date.UTC(targetYear, targetMonth - 1, endDay)).toISOString().slice(0, 10)
}

/** Whole days from `from` to `to`. */
export function daysFrom(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

function shift(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

/**
 * A start date (1-month pilot) whose end lies `min`–`max` days after `today`, other than the ends in `avoid` (a
 * changed end resets the reminders).
 */
export function startEndingIn(today: string, min: number, max: number, avoid: readonly string[] = []): string {
  for (let back = 0; back < 62; back += 1) {
    const start = shift(today, -back)
    const end = pilotEnd(start, 1)
    const left = daysFrom(today, end)
    if (left >= min && left <= max && !avoid.includes(end)) return start
  }
  throw new Error(`[internal] no 1-month start ends ${String(min)}–${String(max)} days after ${today}`)
}

/** An operator write on `…/pilots/{id}[/action]`; the answer's status and body. */
export async function pilotWrite(
  request: APIRequestContext,
  token: string,
  id: string,
  action: '' | 'mark-paid' | 'extend' | 'end',
  data: Record<string, unknown>,
): Promise<{ status: number; body: PilotRow | null }> {
  const path = action === '' ? `/api/pilot_register/pilots/${id}` : `/api/pilot_register/pilots/${id}/${action}`
  const answer = await call<PilotRow>(request, action === '' ? 'PUT' : 'POST', path, token, { data })
  return { status: answer.status, body: answer.body ?? null }
}

export type DailyRun = {
  status: string
  advance: { done: boolean; skipped: string | null; to: string | null }
  reminder: { done: boolean; skipped: string | null; days: number | null; recipients: number; operator: string | null }
  /** Phase 4 (#1027): the lapse step and the lapse notice (`switch_off` unless the run turns the switch on). */
  lapse: {
    done: boolean
    skipped: string | null
    stage: string | null
    startedOn: string | null
    deleteAfter: string | null
  }
  lapseNotice: {
    done: boolean
    skipped: string | null
    notice: string | null
    recipients: number
    operator: string | null
  }
  /** Operator usage statistics (#1396): the usage step, last and isolated. */
  usage: {
    done: boolean
    skipped: string | null
    days: string[]
    written: number
    failed: string[]
    problem: string | null
    /** Phase 2 (#1397): the quiet flag's move on this run. */
    quiet: {
      done: boolean
      skipped: string | null
      quietSince: string | null
      notice: string | null
      operator: string | null
    }
  }
}

/**
 * `pilot_register daily` for one club, in the CLI process (`env` adds variables, e.g. an unset operator address). The
 * lapse switch is off unless `env` turns it on (`VEREINO_PILOT_LAPSE_RULE: 'on'`, TEST-PR09): the phase 1–3 tests keep
 * their behaviour although the runner turns the switch on for the app (#1027).
 */
export function runPilotDaily(club: CliClub, env: Record<string, string> = {}): DailyRun {
  return mercato(['pilot_register', 'daily', '--tenant', club.tenantId, '--org', club.organizationId], {
    VEREINO_PILOT_LAPSE_RULE: 'off',
    ...env,
  }) as DailyRun
}

export type ReminderDelivery = {
  template_id: string
  idempotency_key: string
  channel: string
  locale: string
  person_id: string | null
}

/** The deliveries of every dispatch the register enqueued for the row `pilotId` (in the club's scope). */
export async function reminderDeliveries(pilotId: string): Promise<ReminderDelivery[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<ReminderDelivery>(
      `select d.template_id, d.idempotency_key, r.channel, r.locale, r.person_id
         from foundation_dispatches d join foundation_deliveries r on r.dispatch_id = d.id
        where d.source_id = $1 and d.source_module = 'pilot_register'
        order by d.idempotency_key, r.channel`,
      [pilotId],
    )
    return rows
  })
}

/** The sent-reminder timestamps of a row (the API does not show them). */
export async function reminderStamps(pilotId: string): Promise<{ r30: Date | null; r7: Date | null }> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ r30: Date | null; r7: Date | null }>(
      `select reminder_30_sent_at as r30, reminder_7_sent_at as r7 from pilot_register_pilots where id = $1`,
      [pilotId],
    )
    return rows[0]
  })
}

export type ClubPilot = {
  status: string
  endDate: string | null
  daysLeft: number | null
  firstPaidMonth: string | null
  priceGuaranteedUntil: string | null
  contactEmail: string | null
  banner: 'ending' | 'ended' | null
}

/** `GET /api/pilot_register/club-status` as a club administrator. */
export async function clubPilotOf(request: APIRequestContext, token: string): Promise<ClubPilot | null> {
  const answer = await call<{ pilot: ClubPilot | null }>(request, 'GET', '/api/pilot_register/club-status', token)
  expect(answer.status, JSON.stringify(answer.body)).toBe(200)
  return answer.body?.pilot ?? null
}

export type PilotSnapshot = { month: string; activePlayers: number; tierLabel: string | null; takenAt: string }

export type PilotDetail = PilotRow & {
  latestCount: number | null
  latestTier: string | null
  snapshots: PilotSnapshot[]
}

/** `GET /api/pilot_register/pilots/{id}`: the row with its monthly snapshots. */
export async function pilotDetail(request: APIRequestContext, token: string, id: string): Promise<PilotDetail> {
  const detail = await call<PilotDetail>(request, 'GET', `/api/pilot_register/pilots/${id}`, token)
  expect(detail.status, JSON.stringify(detail.body)).toBe(200)
  return detail.body as PilotDetail
}

export type Tier = { id: string; label: string; minActivePlayers: number; updatedAt: string }

export async function listTiers(request: APIRequestContext, token: string): Promise<Tier[]> {
  const list = await call<{ items: Tier[] }>(request, 'GET', '/api/pilot_register/tiers', token)
  expect(list.status, JSON.stringify(list.body)).toBe(200)
  return list.body?.items ?? []
}

export async function createTier(
  request: APIRequestContext,
  token: string,
  label: string,
  minActivePlayers: number,
): Promise<Tier> {
  const created = await call<Tier>(request, 'POST', '/api/pilot_register/tiers', token, {
    data: { label, minActivePlayers },
  })
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  return created.body as Tier
}

/** Deletes every tier of the operator scope (the tiers are shared by every test of the run). */
export async function clearTiers(request: APIRequestContext, token: string): Promise<void> {
  for (const tier of await listTiers(request, token)) {
    const deleted = await call(request, 'DELETE', '/api/pilot_register/tiers', token, {
      data: { id: tier.id, updatedAt: tier.updatedAt },
    })
    expect(deleted.status, JSON.stringify(deleted.body)).toBe(200)
  }
}

export const DAILY_JOB = 'pilot_register:daily'

/** The club's `pilot_register:daily` job-state row, or null. */
export async function dailyJobRow(
  club: Pick<CliClub, 'tenantId' | 'organizationId'>,
): Promise<{ last_finished_at: Date | null; last_error: string | null } | null> {
  return withClient(async (client) => {
    const result = await client.query<{ last_finished_at: Date | null; last_error: string | null }>(
      `select last_finished_at, last_error from foundation_club_jobs
        where tenant_id = $1 and organization_id = $2 and job_key = $3`,
      [club.tenantId, club.organizationId, DAILY_JOB],
    )
    return result.rows[0] ?? null
  })
}

/**
 * One run of the club's daily job, as the sweep starts it: the job is made due now, `foundation club-jobs sweep`
 * enqueues it and the app's worker runs it; resolves when the run finished, with its recorded error (null on success).
 */
export async function runDailyJob(club: Pick<CliClub, 'tenantId' | 'organizationId'>): Promise<string | null> {
  const before = await withClient(async (client) => {
    const result = await client.query<{ now: Date }>(
      `insert into foundation_club_jobs (tenant_id, organization_id, job_key, next_due_at, created_at, updated_at)
         values ($1, $2, $3, now() - interval '1 minute', now(), now())
         on conflict (tenant_id, organization_id, job_key)
         do update set next_due_at = now() - interval '1 minute', lease_until = null
       returning now() as now`,
      [club.tenantId, club.organizationId, DAILY_JOB],
    )
    return result.rows[0].now
  })
  mercato(['foundation', 'club-jobs', 'sweep', '--job', DAILY_JOB])
  await expect
    .poll(
      async () => {
        const row = await dailyJobRow(club)
        return row?.last_finished_at ? new Date(row.last_finished_at).getTime() >= before.getTime() : false
      },
      { timeout: 90_000 },
    )
    .toBe(true)
  return (await dailyJobRow(club))?.last_error ?? null
}

// --- Operator usage statistics (#1396) ---

export type UsageItem = {
  pilotId: string
  clubName: string
  clubSlug: string | null
  status: string
  counted: boolean
  stagingPilot: boolean
  group: string
  latestDay: string | null
  lastStaffSignInDay: string | null
  active7d: number | null
  active7dTrend: 'up' | 'down' | 'flat' | null
  active7dTrendPercent: number | null
  sessionsHeld7d: number | null
  sessionsAttendance7d: number | null
  /** Phase 2 (#1397). */
  quietSince: string | null
}

export type UsageList = { items: UsageItem[]; total: number; dataUpTo: string | null }

/** `GET /api/pilot_register/usage/clubs` as the operator (`query` without the leading `?`). */
export async function usageList(request: APIRequestContext, token: string, query = ''): Promise<UsageList> {
  const answer = await call<UsageList>(request, 'GET', `/api/pilot_register/usage/clubs?pageSize=100&${query}`, token)
  expect(answer.status, JSON.stringify(answer.body)).toBe(200)
  return answer.body as UsageList
}

/** `POST …/pilots/{id}/staging-pilot`. */
export async function setStagingPilot(
  request: APIRequestContext,
  token: string,
  row: { id: string; updatedAt: string },
  stagingPilot: boolean,
  reason: string | null,
): Promise<{ status: number; body: (PilotRow & { stagingPilot: boolean; stagingPilotSince: string | null }) | null }> {
  const answer = await call<PilotRow & { stagingPilot: boolean; stagingPilotSince: string | null }>(
    request,
    'POST',
    `/api/pilot_register/pilots/${row.id}/staging-pilot`,
    token,
    { data: { updatedAt: row.updatedAt, stagingPilot, ...(reason === null ? {} : { reason }) } },
  )
  return { status: answer.status, body: answer.body ?? null }
}

/** The stored usage of a register row on one day, by metric. */
export async function usageRowsOf(pilotId: string, day?: string): Promise<Record<string, number>> {
  return withClient(async (client) => {
    const result = await client.query<{ metric: string; value: number }>(
      `select metric, value from pilot_register_usage_days
        where pilot_id = $1 ${day ? 'and day = $2' : ''} order by metric`,
      day ? [pilotId, day] : [pilotId],
    )
    return Object.fromEntries(result.rows.map((row) => [row.metric, row.value]))
  })
}

/** How many usage rows a register row has. */
export async function usageRowCount(pilotId: string): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query<{ count: string }>(
      'select count(*) as count from pilot_register_usage_days where pilot_id = $1',
      [pilotId],
    )
    return Number(result.rows[0].count)
  })
}

// --- Operator usage statistics phase 2 (#1397) ---

/** The calendar day `offset` days from today in `timeZone` (`YYYY-MM-DD`). */
export function zoneDay(timeZone: string, offset = 0): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())
  const date = new Date(`${today}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

/** Moves a counted row to `status` (started 30 days ago unless paid), as the operator corrects it. */
export async function withStatus(
  request: APIRequestContext,
  token: string,
  row: PilotRow,
  status: 'pilot' | 'paid' | 'deciding',
): Promise<PilotRow> {
  const counted = await markCounted(request, token, row)
  const changed = await pilotWrite(request, token, counted.id, '', {
    updatedAt: counted.updatedAt,
    status,
    ...(status === 'paid' ? {} : { startDate: zoneDay('Europe/Warsaw', -30) }),
    reason: 'status for the test',
  })
  expect(changed.status, JSON.stringify(changed.body)).toBe(200)
  return changed.body as PilotRow
}

export type UsageSeed = { day: string; metric: string; value: number }

/** Stores usage rows of a register row in the operator scope, as the daily step would (an existing row stays). */
export async function seedUsage(pilotId: string, rows: UsageSeed[]): Promise<void> {
  await withClient(async (client) => {
    const scope = await client.query<{ tenant_id: string; organization_id: string }>(
      'select tenant_id, organization_id from pilot_register_pilots where id = $1',
      [pilotId],
    )
    const { tenant_id: tenantId, organization_id: organizationId } = scope.rows[0]
    for (const row of rows) {
      await client.query(
        `insert into pilot_register_usage_days (tenant_id, organization_id, pilot_id, day, metric, value, created_at)
         values ($1, $2, $3, $4, $5, $6, now()) on conflict do nothing`,
        [tenantId, organizationId, pilotId, row.day, row.metric, row.value],
      )
    }
  })
}

export type QuietState = { quietSince: string | null; lastNotice: number | null }

/** The quiet state of a register row (the list shows only `quietSince`). */
export async function quietStateOf(pilotId: string): Promise<QuietState> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ quiet_since: string | null; quiet_last_notice: number | null }>(
      `select to_char(quiet_since, 'YYYY-MM-DD') as quiet_since, quiet_last_notice
         from pilot_register_pilots where id = $1`,
      [pilotId],
    )
    return { quietSince: rows[0]?.quiet_since ?? null, lastNotice: rows[0]?.quiet_last_notice ?? null }
  })
}

type PilotColumns = Partial<{
  quiet_since: string | null
  quiet_last_notice: number | null
  staging_pilot_since: string
  club_time_zone: string
}>

/**
 * Sets columns of a register row directly — the test's clock: a quiet spell that started earlier, a staging pilot
 * marked earlier, another club time zone (so the club's "today" moves).
 */
export async function setPilotColumns(pilotId: string, columns: PilotColumns): Promise<void> {
  const entries = Object.entries(columns)
  const assignments = entries.map(([key], index) => `${key} = $${String(index + 2)}`).join(', ')
  await withClient((client) =>
    client.query(`update pilot_register_pilots set ${assignments} where id = $1`, [
      pilotId,
      ...entries.map(([, value]) => value),
    ]),
  )
}
