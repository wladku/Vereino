import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { deleteOrganizationIfExists, deleteUserIfExists } from '@open-mercato/core/helpers/integration/authFixtures'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { getAuthToken } from '../_fixtures/auth'
import { APP_ROOT, createClub, mercato, uniqueSuffix, type Club } from '../_fixtures/club'

// ISSUE-1744: the generic deny seams of the foundation, with fixture entries registered by a QA-only probe process (the
// running app registers none, and no optional package is named here).
// - Tenant prefix deny: through the real API catch-all, a registered API prefix answers 404 to a caller its entry
//   refuses and passes for an allowed one; two entries compose; the optional `apiRequestGuard` still applies.
// - Feature deny: `foundation acl-deny status` lists the denied feature in the fixture tenant's role and user ACLs only;
//   `sync-role-acls-if-changed --force` strips it there (also a covering wildcard), keeps it elsewhere, and its hash
//   includes the entry; the status then prints nothing; `club_core create-club` strips it from the new club.
// - Without an entry (the real CLI), `acl-deny status` prints nothing and the sync prints no strip.
test.describe.configure({ timeout: 900_000 })

const PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'tenant-deny-probe', 'probe.mjs')
const DENIED = 'people.persons.view'
const ADMIN_ROLE = 'vereino_club_admin'

type Step = Record<string, unknown>

function runProbe(steps: Step[]): Array<Record<string, unknown>> {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const run = spawnSync(process.execPath, [PROBE, JSON.stringify({ steps })], {
      cwd: APP_ROOT,
      env: { ...process.env, QUEUE_BASE_DIR: queueDir },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 600_000,
    })
    const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (run.status !== 0 || !last.startsWith('{')) {
      throw new Error(
        `[internal] the tenant deny probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
      )
    }
    return (JSON.parse(last) as { outputs: Array<Record<string, unknown>> }).outputs
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

/** The JSON lines a real `yarn mercato foundation …` printed (no fixture entry in that process). */
function realFoundationCli(args: string[]): { exitCode: number | null; lines: Array<Record<string, unknown>> } {
  const run = spawnSync('yarn', ['mercato', 'foundation', ...args], {
    cwd: APP_ROOT,
    env: process.env,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 300_000,
  })
  const lines = run.stdout
    .split(/\r?\n/)
    .filter((line) => line.trim().startsWith('{'))
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    // The platform logger may print its own JSON lines (pg pool); keep the command's.
    .filter((line) => 'status' in line || 'tenantId' in line)
  return { exitCode: run.status, lines }
}

async function roleFeatures(tenantId: string, role = ADMIN_ROLE): Promise<string[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ features_json: string[] | null }>(
      `select a.features_json from role_acls a join roles r on r.id = a.role_id
        where r.name = $1 and a.tenant_id = $2 and a.deleted_at is null and r.deleted_at is null`,
      [role, tenantId],
    )
    return rows.flatMap((row) => row.features_json ?? [])
  })
}

async function userFeatures(userId: string): Promise<string[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ features_json: string[] | null }>(
      `select features_json from user_acls where user_id = $1 and deleted_at is null`,
      [userId],
    )
    return rows.flatMap((row) => row.features_json ?? [])
  })
}

async function giveUserAcl(club: Club): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `insert into user_acls (id, user_id, tenant_id, features_json, is_super_admin, created_at)
       values (gen_random_uuid(), $1, $2, $3::json, false, now())`,
      [club.adminUserId, club.tenant.tenantId, JSON.stringify([DENIED, 'people.self.view'])],
    )
  })
}

async function dropUserAcls(clubs: Club[]): Promise<void> {
  await withClient(async (client) => {
    await client.query(`delete from user_acls where user_id = any($1::uuid[])`, [clubs.map((club) => club.adminUserId)])
  })
}

test('ISSUE-1744 tenant prefix deny and feature deny with fixture entries', async ({ request }) => {
  test.setTimeout(900_000)
  const denied = await createClub(request, 'ISSUE-1744-denied')
  const allowed = await createClub(request, 'ISSUE-1744-allowed')
  const slug = `issue-1744-${uniqueSuffix()}`.toLowerCase()
  let created: { tenantId: string; organizationId: string; adminUserId: string } | null = null
  try {
    // Without an entry nothing is reported and the sync line carries no strip.
    const cleanStatus = realFoundationCli(['acl-deny', 'status'])
    expect(cleanStatus.exitCode).toBe(0)
    expect(cleanStatus.lines).toEqual([])
    const usage = realFoundationCli(['acl-deny', 'nonsense'])
    expect(usage.exitCode).not.toBe(0)

    // Tenant prefix deny through the API catch-all.
    const api = runProbe([
      { op: 'prefixDeny', allowedTenantId: allowed.tenant.tenantId },
      { op: 'api', path: '/api/people/persons', token: denied.adminToken },
      { op: 'api', path: '/api/people/persons', token: allowed.adminToken },
      { op: 'api', path: '/api/people/role-assignments', token: allowed.adminToken },
      { op: 'api', path: '/api/people/persons', token: allowed.adminToken, guard: true },
      { op: 'api', path: '/api/people/persons', token: denied.adminToken, guard: true },
      { op: 'api', path: '/api/club_core/settings', token: denied.adminToken },
      { op: 'api', path: '/api/People/Persons', token: allowed.adminToken },
      { op: 'api', path: '/api/People/Persons', token: denied.adminToken },
    ])
    expect(api[0]).toEqual({ registered: ['qa_fixture.closed', 'qa_fixture.module'] })
    // A refused caller gets 404, an allowed one the route's own answer.
    expect(api[1]).toEqual({ status: 404 })
    expect(api[2]).toEqual({ status: 200 })
    // Two entries compose: the second closes a sub-prefix to the allowed caller too.
    expect(api[3]).toEqual({ status: 404 })
    // The optional `apiRequestGuard` still applies after an allowing entry, and the prefix deny answers first.
    expect(api[4]).toEqual({ status: 403 })
    expect(api[5]).toEqual({ status: 404 })
    // A path outside every prefix is untouched.
    expect(api[6].status).not.toBe(404)
    // #1957: the platform reaches a route whatever the letter case of its path, and so does the deny.
    expect(api[7]).toEqual({ status: 200 })
    expect(api[8]).toEqual({ status: 404 })

    // Feature deny: role ACL (`people.*` covers the denied feature) and a user ACL holding it, in both clubs.
    expect(await roleFeatures(denied.tenant.tenantId)).toContain('people.*')
    await giveUserAcl(denied)
    await giveUserAcl(allowed)
    const features = runProbe([
      { op: 'featureDeny', feature: DENIED, tenantIds: [denied.tenant.tenantId] },
      { op: 'cli', module: 'foundation', args: ['acl-deny', 'status'] },
      { op: 'cli', module: 'foundation', args: ['sync-role-acls-if-changed', '--force'] },
      { op: 'cli', module: 'foundation', args: ['acl-deny', 'status'] },
    ])
    const before = features[1].lines as Array<{ tenantId: string; kind: string; entry: string; features: string[] }>
    expect(before.length).toBeGreaterThan(0)
    expect(new Set(before.map((finding) => finding.tenantId))).toEqual(new Set([denied.tenant.tenantId]))
    expect(before.map((finding) => finding.kind)).toEqual(expect.arrayContaining(['role', 'user']))
    expect(before.every((finding) => finding.entry === 'qa_fixture.features')).toBe(true)
    const synced = (features[2].lines as Array<Record<string, unknown>>).find((line) => line.status === 'synced')
    expect(synced).toMatchObject({ reason: 'forced', featureDeny: { tenants: 1 } })
    expect((synced?.featureDeny as { rolesChanged: number }).rolesChanged).toBeGreaterThan(0)
    expect((synced?.featureDeny as { usersChanged: number }).usersChanged).toBe(1)
    expect(features[3].lines).toEqual([])
    expect(await roleFeatures(denied.tenant.tenantId)).not.toContain('people.*')
    expect(await userFeatures(denied.adminUserId)).toEqual(['people.self.view'])
    expect(await roleFeatures(allowed.tenant.tenantId)).toContain('people.*')
    expect(await userFeatures(allowed.adminUserId)).toEqual([DENIED, 'people.self.view'])

    // The entry is part of the hash: the real CLI (no entry) finds the stored hash changed and syncs again.
    const back = realFoundationCli(['sync-role-acls-if-changed'])
    expect(back.exitCode).toBe(0)
    expect(back.lines.find((line) => line.status)).toMatchObject({ status: 'synced', reason: 'changed' })
    expect(back.lines.find((line) => line.status)).not.toHaveProperty('featureDeny')
    expect(await roleFeatures(denied.tenant.tenantId)).toContain('people.*')

    // `create-club` strips the denied features from the new club once its ACLs exist.
    const email = `issue-1744-${uniqueSuffix()}@example.org`.toLowerCase()
    const club = runProbe([
      { op: 'featureDeny', feature: DENIED, tenantIds: [] },
      { op: 'featureDenyTenants', exceptTenantIds: [allowed.tenant.tenantId] },
      {
        op: 'cli',
        module: 'club_core',
        args: [
          'create-club',
          '--slug',
          slug,
          '--name',
          'Issue 1744 club',
          '--admin-email',
          email,
          '--admin-first-name',
          'Ada',
          '--admin-last-name',
          'Admin',
          '--timezone',
          'Europe/Warsaw',
          '--locale',
          'en',
        ],
      },
    ])
    const outcome = (club[2].lines as Array<Record<string, unknown>>).find((line) => line.status === 'created')
    expect(outcome, JSON.stringify(club[2])).toBeTruthy()
    created = outcome as unknown as { tenantId: string; organizationId: string; adminUserId: string }
    const createdFeatures = await roleFeatures(created.tenantId)
    expect(createdFeatures.length).toBeGreaterThan(0)
    expect(createdFeatures).not.toContain('people.*')
    expect(createdFeatures).not.toContain(DENIED)
  } finally {
    await dropUserAcls([denied, allowed])
    if (created) {
      const superToken = await getAuthToken(request, 'superadmin')
      await deleteUserIfExists(request, superToken, created.adminUserId)
      await deleteOrganizationIfExists(request, superToken, created.organizationId)
    }
    await denied.cleanup()
    await allowed.cleanup()
    // Leave the stored hash and every ACL as the real CLI (no entry) syncs them.
    mercato(['foundation', 'sync-role-acls-if-changed', '--force'])
  }
})
