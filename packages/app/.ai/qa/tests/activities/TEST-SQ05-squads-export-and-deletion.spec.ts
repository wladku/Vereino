import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays } from '../_fixtures/activities'
import { familyFor, oneOff } from '../_fixtures/attendance'
import {
  APP_ROOT,
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  calendarDate,
  call,
  createClub,
  createPerson,
  uniqueSuffix,
} from '../_fixtures/club'
import { documentOf, exportPerson, section } from '../_fixtures/data-export'
import { addMembership } from '../_fixtures/groups'
import { personVersion } from '../_fixtures/medical'
import { publish } from '../_fixtures/publication'
import { putSquad } from '../_fixtures/squads'

// Match call-up spec phase 1 (#1927; REQ-SQ06, AC-SQ06): TEST-SQ05 — (1) a called-up child's person data export lists
// the call-up with its session; (2) an adult participant in the squad leaves and is anonymised: their call-up is deleted,
// the others stay; (3) a club with a squad is offboarded and exported — the archive holds both squad tables — and
// deleted after the notice period: no squad row of the club is left.
test.describe.configure({ timeout: 480_000 })

type Cli = { exitCode: number | null; output: Record<string, unknown> | null }

function clubCli(args: string[]): Cli {
  const run = spawnSync('yarn', ['mercato', 'club_core', ...args], {
    cwd: APP_ROOT,
    env: { ...process.env, VAULT_ADMIN_TOKEN: process.env.VEREINO_QA_VAULT_ADMIN_TOKEN ?? '' },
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
    .find((entry) => entry !== null && 'status' in entry)
  return { exitCode: run.status, output: output ?? null }
}

async function rowCount(table: string, tenantId: string, personId?: string): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query<{ count: string }>(
      `select count(*)::text as count from ${table} where tenant_id = $1${personId ? ' and person_id = $2' : ''}`,
      personId ? [tenantId, personId] : [tenantId],
    )
    return Number(result.rows[0]?.count ?? 0)
  })
}

test('TEST-SQ05 call-ups are in the person export, leave with an erased person, and go with a deleted club', async ({
  request,
}) => {
  test.setTimeout(480_000)
  const club = await createClub(request, 'test-sq05')
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-sq05-'))
  let deleted = false
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const former = await createPerson(request, admin, {
      firstName: 'Bartek',
      lastName: 'Dawny',
      birthDate: birthDateTurning(25),
    })
    await addMembership(request, admin, {
      groupId: family.zaki,
      personId: former,
      role: 'participant',
      validFrom: addDays(calendarDate(), -30),
    })
    const match = await oneOff(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Mecz ligowy SQ05',
      type: 'match',
      weekday: 'SA',
      fromDaysAhead: 2,
      start: '10:00',
      end: '11:30',
    })
    const sent = await putSquad(request, admin, match.session.id, [family.younger.personId, former], null)
    expect(sent.status, JSON.stringify(sent.body)).toBe(200)

    // (1) Hania's person data export holds her own call-up with its session.
    const document = documentOf(await exportPerson(request, admin, family.younger.personId))
    const rows = section(document, 'activities_squad_members').rows
    expect(rows).toEqual([expect.objectContaining({ occurrenceId: match.session.id, sentAt: expect.any(String) })])

    // (2) The erasure of the adult participant deletes his call-up only.
    expect(await rowCount('activities_squad_members', club.tenant.tenantId, former)).toBe(1)
    const lastDay = calendarDate()
    const preview = await call<{ previewToken?: string }>(request, 'POST', '/api/people/departures/preview', admin, {
      data: { personIds: [former], lastDay },
    })
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const departed = await call(request, 'POST', '/api/people/departures', admin, {
      data: { personIds: [former], lastDay, previewToken: preview.body?.previewToken },
    })
    expect(departed.status, JSON.stringify(departed.body)).toBe(200)
    // DD-SQ11: the departure keeps the call-up (the hand-over is undoable).
    expect(await rowCount('activities_squad_members', club.tenant.tenantId, former)).toBe(1)
    const recorded = await call<{ id?: string }>(request, 'POST', '/api/people/departure-requests', admin, {
      data: { subjectPersonId: former, requesterKind: 'self', erasure: true, note: 'Pismo' },
    })
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(201)
    const anonymized = await call(request, 'POST', `/api/people/persons/${former}/anonymize`, admin, {
      data: { requestId: String(recorded.body?.id), confirmLastName: 'Dawny' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: await personVersion(request, admin, former) },
    })
    expect(anonymized.status, JSON.stringify(anonymized.body)).toBe(200)
    expect(await rowCount('activities_squad_members', club.tenant.tenantId, former)).toBe(0)
    expect(await rowCount('activities_squad_members', club.tenant.tenantId, family.younger.personId)).toBe(1)

    // (3) The club's export holds its squads; the deletion leaves none.
    const slug = `sq05-${uniqueSuffix()}`
    await publish(request, admin, slug, [])
    const offboarded = clubCli(['offboard-club', '--slug', slug])
    expect(offboarded.exitCode, JSON.stringify(offboarded.output)).toBe(0)
    const archive = path.join(work, `${slug}.zip`)
    const exported = clubCli(['export-club', '--slug', slug, '--out', archive])
    expect(exported.exitCode, JSON.stringify(exported.output)).toBe(0)
    const zip = await JSZip.loadAsync(fs.readFileSync(archive))
    const entry = zip.file('data/activities.json')
    if (!entry) throw new Error('[test] the archive has no data/activities.json')
    const activities = JSON.parse(await entry.async('string')) as Record<string, Record<string, unknown>[]>
    expect(activities.activities_squads).toHaveLength(1)
    expect(activities.activities_squad_members).toHaveLength(1)
    expect(JSON.stringify(activities.activities_squad_members)).toContain(family.younger.personId)
    await withClient((client) =>
      client.query(
        `update club_core_club_settings set offboarding_delete_after = now() - interval '1 minute' where tenant_id = $1`,
        [club.tenant.tenantId],
      ),
    )
    const removed = clubCli(['delete-club', '--slug', slug, '--confirm', slug])
    expect(removed.exitCode, JSON.stringify(removed.output)).toBe(0)
    expect(removed.output).toMatchObject({ status: 'deleted' })
    deleted = true
    expect(await rowCount('activities_squads', club.tenant.tenantId)).toBe(0)
    expect(await rowCount('activities_squad_members', club.tenant.tenantId)).toBe(0)
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
    if (!deleted) await club.cleanup()
  }
})
