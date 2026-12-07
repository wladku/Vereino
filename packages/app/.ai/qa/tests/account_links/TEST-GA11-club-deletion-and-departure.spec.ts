import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'
import { deleteUserIfExists } from '@open-mercato/core/helpers/integration/authFixtures'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import {
  at,
  clubAtAddress,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  membershipsOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { APP_ROOT, mercato, testEmailFor } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'

// TEST-GA11 (guardian account spec BR-GA11, BR-GA4, REQ-GA06; Q-GA03; #1139): G's account began in club B and links
// clubs A and C too. `club_core delete-club` of B removes B's row and leaves A and C linked; then G's account in C
// closes (a departure) and the club's cleanup removes C's row and — one row being left — A's row too: A shows no
// other club. The dry run of the deletion counts nothing beyond B while A and C stay linked. Before that,
// `club_core export-club` of A carries A's own membership row only, none of B or C (#1220).
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
let clubC: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(400_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'ga11a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'ga11b')
  cleanups.push(() => clubB.club.cleanup())
  clubC = await clubAtAddress(request, app, 'ga11c')
  cleanups.push(() => clubC.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

/** `yarn mercato club_core <args>`: the exit code and the JSON line with a `status` it printed. */
function clubCli(args: string[]): { exitCode: number | null; output: Record<string, unknown> | null } {
  const run = spawnSync('yarn', ['mercato', 'club_core', ...args], {
    cwd: APP_ROOT,
    env: { ...process.env, VAULT_ADMIN_TOKEN: process.env.VEREINO_QA_VAULT_ADMIN_TOKEN ?? '' },
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 300_000,
  })
  const output = run.stdout
    .split(/\r?\n/)
    .filter((line) => line.trim().startsWith('{'))
    .map((line) => {
      try {
        return JSON.parse(line) as Record<string, unknown>
      } catch {
        return null
      }
    })
    .reverse()
    .find((entry) => entry !== null && typeof entry.status === 'string')
  return { exitCode: run.status, output: output ?? null }
}

/** The `account_links_memberships` rows of the `export-club` archive at `file`. */
async function exportedMemberships(file: string): Promise<Record<string, unknown>[]> {
  const zip = await JSZip.loadAsync(fs.readFileSync(file))
  const entry = zip.file('data/account_links.json')
  if (!entry) return []
  const data = JSON.parse(await entry.async('string')) as { account_links_memberships?: Record<string, unknown>[] }
  return data.account_links_memberships ?? []
}

test('TEST-GA11 a club deletion and a departure remove their rows and the rows they leave alone', async ({
  request,
}) => {
  const email = testEmailFor('Anna')
  const guardian = await memberWithPassword(request, clubB, email, 'Anna')
  const inA = await invitationFor(request, clubA, email, 'Anna')
  const inC = await invitationFor(request, clubC, email, 'Anna')
  const bToken = (await tokenIn(request, email, guardian.password, clubB.tenantId)).token
  expect((await linkThroughApi(request, clubB, clubA, inA, bToken)).status).toBe(200)
  expect((await linkThroughApi(request, clubB, clubC, inC, bToken)).status).toBe(200)
  const users = [guardian.userId, inA.userId, inC.userId]
  const before = await membershipsOf(users)
  expect(before.map((row) => [row.user_id, row.linked_via])).toEqual([
    [guardian.userId, 'origin'],
    [inA.userId, 'invitation'],
    [inC.userId, 'invitation'],
  ])
  expect(new Set(before.map((row) => row.account_id)).size).toBe(1)

  // `export-club` of A carries A's own row only: none of B's or C's rows of the same account (#1220).
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-ga11-'))
  cleanups.push(() => fs.promises.rm(work, { recursive: true, force: true }))
  const archive = path.join(work, `${clubA.slug}.zip`)
  const exported = clubCli(['export-club', '--slug', clubA.slug, '--out', archive])
  expect(exported.exitCode, JSON.stringify(exported.output)).toBe(0)
  const exportedRows = await exportedMemberships(archive)
  expect(exportedRows.map((row) => [row.user_id, row.tenant_id])).toEqual([[inA.userId, clubA.tenantId]])
  expect(JSON.stringify(exportedRows)).not.toContain(guardian.userId)
  expect(JSON.stringify(exportedRows)).not.toContain(inC.userId)

  // Club B leaves: its row goes with its tables; A and C keep two rows, so nothing beyond B is removed.
  expect(clubCli(['offboard-club', '--slug', clubB.slug]).output).toMatchObject({ status: 'offboarded' })
  await withClient((client) =>
    client.query(
      `update club_core_club_settings set offboarding_delete_after = now() - interval '1 minute' where tenant_id = $1`,
      [clubB.tenantId],
    ),
  )
  const dry = clubCli(['delete-club', '--slug', clubB.slug, '--confirm', clubB.slug, '--dry-run'])
  expect(JSON.stringify(dry.output)).not.toContain(
    '"module":"account_links","table":"account_links_memberships","rows":2',
  )
  const deleted = clubCli(['delete-club', '--slug', clubB.slug, '--confirm', clubB.slug])
  expect(deleted.exitCode, JSON.stringify(deleted.output)).toBe(0)
  const afterDeletion = await membershipsOf(users)
  expect(afterDeletion.map((row) => row.user_id).sort()).toEqual([inA.userId, inC.userId].sort())

  // G's account in C closes (a departure); the club's cleanup removes C's row and the row it leaves alone in A.
  await deleteUserIfExists(request, clubC.club.superToken, inC.userId)
  const cleaned = mercato(['account_links', 'cleanup', '--tenant', clubC.tenantId, '--org', clubC.organizationId])
  expect(cleaned).toMatchObject({ memberships: 2 })
  expect(await membershipsOf(users)).toEqual([])

  // A shows no other club any more.
  const aToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  expect((await at(request, 'GET', `${clubA.origin}/api/account_links/me`, { token: aToken })).body).toEqual({
    clubs: [],
  })
})
