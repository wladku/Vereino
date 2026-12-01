// Fixtures of the pilot register tests (pilot register spec *Integration Coverage*, phase 1; #993): the operator scope
// the runner configures (`VEREINO_OPERATOR_*`, created here with `pilot_register init-operator-scope`), the operator's
// token, clubs created the way production creates them (`club_core create-club`, whose `club_core.club.created`
// subscriber runs in the CLI process), the club administrator's sign-in and the register row of a club.
import { spawnSync } from 'node:child_process'
import { expect, type APIRequestContext } from '@playwright/test'
import { deleteOrganizationIfExists, deleteUserIfExists } from '@open-mercato/core/helpers/integration/authFixtures'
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
