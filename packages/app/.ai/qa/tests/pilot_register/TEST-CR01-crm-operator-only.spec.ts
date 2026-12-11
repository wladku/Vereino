import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { getAuthToken, signInBrowserContext } from '../_fixtures/auth'
import { memberAccount } from '../_fixtures/attendance'
import { APP_ROOT, birthDateTurning, call, createClub, createPerson, uniqueSuffix, type Club } from '../_fixtures/club'
import {
  createCliClub,
  operatorSession,
  removeCliClub,
  signInWithNewPassword,
  type CliClub,
} from '../_fixtures/pilot-register'

// TEST-CR01 (operator CRM spec *Integration Coverage*, REQ-CR02, REQ-CR03, CR-AC-02; DD-CR03, DD-CR04; #1444): the
// upstream CRM is the operator's only. Clubs made by `club_core create-club` hold no `customers.*` or
// `feature_toggles.*` feature, neither after the creation nor after the deploy's role-ACL sync; every route of the
// platform inventory `inventory/customers.json` answers 404 to the administrators of two clubs, a member of a third club
// and the platform superadmin — also after a CRM feature is written into club A's `admin` role by hand, which
// `foundation acl-deny status` then reports and the next sync strips — while the operator gets its answers; a club search
// finds no CRM company; a club administrator's panel has no CRM menu entry and a CRM page shows the not-found page.
test.describe.configure({ timeout: 900_000 })

const INVENTORY = path.join(APP_ROOT, '.ai/qa/tests/_fixtures/isolation/inventory/customers.json')
const DENIED = `(f like 'customers.%' or f like 'feature_toggles.%')`

type Inventory = { routes: Record<string, Record<string, unknown>> }
type Probe = { method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; url: string }

/** Every route and method of the installed module, its `[param]` segments bound to an id nobody has. */
function crmProbes(): Probe[] {
  const inventory = JSON.parse(fs.readFileSync(INVENTORY, 'utf8')) as Inventory
  const unknownId = '00000000-0000-4000-8000-000000001444'
  return Object.entries(inventory.routes).flatMap(([url, methods]) =>
    Object.keys(methods).map((method) => ({
      method: method as Probe['method'],
      url: url.replace(/\[[^\]]+\]/g, unknownId),
    })),
  )
}

/** Live role and user ACL rows of the tenants that still hold a denied feature. */
async function deniedRows(tenantIds: readonly string[]): Promise<{ roleAcls: number; userAcls: number }> {
  return withClient(async (client) => {
    const count = async (table: string) => {
      const { rows } = await client.query<{ n: string }>(
        `select count(*) as n from ${table} a where a.tenant_id = any($1::uuid[]) and a.deleted_at is null
           and exists (select 1 from jsonb_array_elements_text(coalesce(a.features_json::jsonb, '[]'::jsonb)) f where ${DENIED})`,
        [tenantIds],
      )
      return Number(rows[0]?.n ?? 0)
    }
    return { roleAcls: await count('role_acls'), userAcls: await count('user_acls') }
  })
}

/** Adds `feature` to the club's platform `admin` role ACL by a direct write, as a hand-made grant would. */
async function grantByHand(club: CliClub, feature: string): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `update role_acls set features_json = coalesce(features_json::jsonb, '[]'::jsonb) || to_jsonb($3::text)
         where tenant_id = $1 and deleted_at is null
           and role_id = (select id from roles where tenant_id = $1 and name = $2 and deleted_at is null)`,
      [club.tenantId, 'admin', feature],
    )
  })
}

function mercatoRun(args: string[]): { exitCode: number | null; lines: Record<string, unknown>[]; stderr: string } {
  const run = spawnSync('yarn', ['mercato', ...args], {
    cwd: APP_ROOT,
    env: { ...process.env, OM_LOG_DESTINATION: 'stderr' },
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 600_000,
  })
  const lines = run.stdout
    .split(/\r?\n/)
    .filter((line) => line.trim().startsWith('{'))
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as Record<string, unknown>]
      } catch {
        return []
      }
    })
  return { exitCode: run.status, lines, stderr: run.stderr.slice(-4000) }
}

async function expectAllNotFound(request: APIRequestContext, who: string, token: string, probes: readonly Probe[]) {
  for (const probe of probes) {
    const answer = await call(request, probe.method, probe.url, token, probe.method === 'GET' ? {} : { data: {} })
    expect(answer.status, `${who} ${probe.method} ${probe.url} ${JSON.stringify(answer.body)}`).toBe(404)
  }
}

test('TEST-CR01 every club role and the superadmin meet not-found on every CRM path', async ({ request, page }) => {
  const probes = crmProbes()
  expect(probes.length).toBeGreaterThan(50)
  const { init, token: operator } = await operatorSession(request)
  let clubA: CliClub | null = null
  let clubB: CliClub | null = null
  let clubC: Club | null = null
  try {
    clubA = createCliClub('cr01a')
    clubB = createCliClub('cr01b')
    const tenants = [clubA.tenantId, clubB.tenantId]

    // After the creation and after the deploy's sync: no club ACL holds a denied feature; the operator role keeps its own.
    expect(await deniedRows(tenants)).toEqual({ roleAcls: 0, userAcls: 0 })
    const synced = mercatoRun(['foundation', 'sync-role-acls-if-changed', '--force'])
    expect(synced.exitCode, synced.stderr).toBe(0)
    expect(synced.lines.find((line) => line.status === 'synced')).toMatchObject({ reason: 'forced' })
    expect(await deniedRows(tenants)).toEqual({ roleAcls: 0, userAcls: 0 })
    const operatorFeatures = await withClient(async (client) => {
      const { rows } = await client.query<{ features_json: string[] }>(
        `select a.features_json from role_acls a join roles r on r.id = a.role_id
          where a.tenant_id = $1 and r.name = 'operator' and a.deleted_at is null`,
        [init.tenantId],
      )
      return rows[0]?.features_json ?? []
    })
    expect(operatorFeatures).toEqual(expect.arrayContaining(['customers.companies.manage', 'customers.deals.view']))
    expect(operatorFeatures.filter((feature) => feature.startsWith('customers.email.'))).toEqual([])

    // The operator's CRM answers; a company it creates is the search marker below.
    const marker = `CR01 Orlik ${uniqueSuffix()}`
    const company = await call(request, 'POST', '/api/customers/companies', operator, {
      data: { displayName: marker },
    })
    expect(company.status, JSON.stringify(company.body)).toBe(201)
    for (const url of [
      '/api/customers/companies',
      '/api/customers/people',
      '/api/customers/deals',
      '/api/customers/pipelines',
    ]) {
      const answer = await call(request, 'GET', url, operator)
      expect(answer.status, `operator GET ${url} ${JSON.stringify(answer.body)}`).toBe(200)
    }
    const operatorList = await call(request, 'GET', '/api/customers/companies', operator)
    expect(JSON.stringify(operatorList.body)).toContain(marker)

    // Outsiders: two club administrators (the platform `admin` role), a member of a third club, the superadmin.
    const adminA = await signInWithNewPassword(request, clubA.adminUserId, clubA.email)
    const adminB = await signInWithNewPassword(request, clubB.adminUserId, clubB.email)
    clubC = await createClub(request, 'test-cr01-c')
    const memberId = await createPerson(request, clubC.adminToken, {
      firstName: 'Ola',
      lastName: 'Nowak',
      birthDate: birthDateTurning(30),
    })
    const member = await memberAccount(request, clubC, memberId, 'cr01-member')
    const superToken = await getAuthToken(request, 'superadmin')
    const outsiders = [
      ['club A administrator', adminA.token],
      ['club B administrator', adminB.token],
      ['club C member', member.token],
      ['platform superadmin', superToken],
    ] as const
    for (const [who, token] of outsiders) await expectAllNotFound(request, who, token, probes)

    // A club's search finds no CRM company (the platform search is closed or empty for it).
    const search = await call<{ results?: unknown[] }>(
      request,
      'GET',
      `/api/search/search?q=${encodeURIComponent(marker)}`,
      adminA.token,
    )
    // The answer echoes the query, so only its results count.
    expect(JSON.stringify(search.body?.results ?? [])).not.toContain(marker)

    // A feature written by hand into club A's `admin` role still reaches nothing; the status reports it; the sync strips it.
    await grantByHand(clubA, 'customers.companies.view')
    expect(await deniedRows([clubA.tenantId])).toEqual({ roleAcls: 1, userAcls: 0 })
    const adminAgain = await signInWithNewPassword(request, clubA.adminUserId, clubA.email)
    await expectAllNotFound(request, 'club A administrator with a hand-made grant', adminAgain.token, probes)
    const status = mercatoRun(['foundation', 'acl-deny', 'status'])
    expect(status.exitCode, status.stderr).toBe(1)
    expect(status.lines).toContainEqual({ tenantId: clubA.tenantId, roleAcls: 1, userAcls: 0 })
    expect(status.lines.find((line) => line.tenantId === init.tenantId)).toBeUndefined()
    const stripped = mercatoRun(['foundation', 'sync-role-acls-if-changed', '--force'])
    expect(stripped.exitCode, stripped.stderr).toBe(0)
    expect(await deniedRows(tenants)).toEqual({ roleAcls: 0, userAcls: 0 })
    const after = mercatoRun(['foundation', 'acl-deny', 'status'])
    expect(after.lines.find((line) => line.tenantId === clubA?.tenantId)).toBeUndefined()

    // The club administrator's panel: no CRM menu entry, and a CRM page is the not-found page.
    await signInBrowserContext(page.request, clubA.email, adminAgain.password)
    await page.goto('/backend')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('a[href^="/backend/customers"], a[href^="/backend/customer-tasks"]')).toHaveCount(0)
    for (const pathname of [
      '/backend/customers/companies',
      '/backend/customer-tasks',
      '/backend/calendar',
      '/backend/config/customers',
    ]) {
      const response = await page.goto(pathname)
      expect(response?.status(), pathname).toBe(404)
    }
  } finally {
    if (clubC) await clubC.cleanup()
    if (clubB) await removeCliClub(request, clubB)
    if (clubA) await removeCliClub(request, clubA)
  }
})
