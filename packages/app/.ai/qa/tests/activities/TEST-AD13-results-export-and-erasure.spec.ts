import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays } from '../_fixtures/activities'
import { familyFor } from '../_fixtures/attendance'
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
import { competitionSession, saveResults, sessionVersion } from '../_fixtures/competitions'
import { documentOf, exportPerson, section } from '../_fixtures/data-export'
import { addMembership } from '../_fixtures/groups'
import { personVersion } from '../_fixtures/medical'
import { publish } from '../_fixtures/publication'

// TEST-AD13 (any-discipline spec REQ-AD13, AC-AD06; #1503): (1) a child's person data export lists their own competition
// result with its session; (2) an adult participant leaves and is anonymised: their results are deleted; (3) a club with
// results is offboarded and exported — the archive holds the results — and deleted after the notice period: no result
// of the club is left.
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

async function resultCount(tenantId: string, personId?: string): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query<{ count: string }>(
      `select count(*)::text as count from activities_competition_results where tenant_id = $1${
        personId ? ' and person_id = $2' : ''
      }`,
      personId ? [tenantId, personId] : [tenantId],
    )
    return Number(result.rows[0]?.count ?? 0)
  })
}

test('TEST-AD13 results are in the person export, leave with an erased person, and go with a deleted club', async ({
  request,
}) => {
  const club = await createClub(request, 'test-ad13')
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-ad13-'))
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
    const competition = await competitionSession(request, club, family)
    const saved = await saveResults(
      request,
      family.coach.token,
      competition,
      [
        { personId: family.younger.personId, place: 1, value: '0:41,27' },
        { personId: former, place: 2 },
      ],
      await sessionVersion(request, family.coach.token, competition),
    )
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)

    // (1) Hania's person data export holds her own result, never the other participant's.
    const document = documentOf(await exportPerson(request, admin, family.younger.personId))
    const rows = section(document, 'activities_competition_results').rows
    expect(rows).toEqual([expect.objectContaining({ occurrenceId: competition, place: 1, value: '0:41,27' })])

    // (2) The erasure of the adult participant deletes his result.
    expect(await resultCount(club.tenant.tenantId, former)).toBe(1)
    const lastDay = calendarDate()
    const preview = await call<{ previewToken?: string }>(request, 'POST', '/api/people/departures/preview', admin, {
      data: { personIds: [former], lastDay },
    })
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const departed = await call(request, 'POST', '/api/people/departures', admin, {
      data: { personIds: [former], lastDay, previewToken: preview.body?.previewToken },
    })
    expect(departed.status, JSON.stringify(departed.body)).toBe(200)
    const recorded = await call<{ id?: string }>(request, 'POST', '/api/people/departure-requests', admin, {
      data: { subjectPersonId: former, requesterKind: 'self', erasure: true, note: 'Pismo' },
    })
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(201)
    const anonymized = await call(request, 'POST', `/api/people/persons/${former}/anonymize`, admin, {
      data: { requestId: String(recorded.body?.id), confirmLastName: 'Dawny' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: await personVersion(request, admin, former) },
    })
    expect(anonymized.status, JSON.stringify(anonymized.body)).toBe(200)
    expect(await resultCount(club.tenant.tenantId, former)).toBe(0)
    expect(await resultCount(club.tenant.tenantId, family.younger.personId)).toBe(1)

    // (3) The club's export holds its results; the deletion leaves none.
    const slug = `ad13-${uniqueSuffix()}`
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
    expect(activities.activities_competition_results).toEqual([
      expect.objectContaining({ place: 1, value: '0:41,27' }),
    ])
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
    expect(await resultCount(club.tenant.tenantId)).toBe(0)
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
    if (!deleted) await club.cleanup()
  }
})
