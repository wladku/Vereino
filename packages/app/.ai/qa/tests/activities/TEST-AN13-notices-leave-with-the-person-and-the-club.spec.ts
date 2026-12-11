import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, weekdayOf } from '../_fixtures/activities'
import { attendanceRowsOf, createNotice, noticeCount } from '../_fixtures/absence-notices'
import { familyFor, upcoming, weeklySeries } from '../_fixtures/attendance'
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
import { addMembership } from '../_fixtures/groups'
import { personVersion } from '../_fixtures/medical'
import { publish } from '../_fixtures/publication'

// Absence notices spec TEST-AN13 (REQ-AN12, AC-AN11; #1420): (1) an adult participant leaves and is anonymised: the
// notices about them are deleted in the erasure (listed as erased records), and the attendance rows keep their "no"
// without the link (in the `activities` departure contributor until the seam of #1410 lands). (2) A club with a notice
// is offboarded, exported — the archive holds the notice with its note decrypted — and deleted after the notice
// period: no notice of the club is left.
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

test('TEST-AN13 an erased person’s notices are deleted; a club export holds its notices and the deletion leaves none', async ({
  request,
}) => {
  const club = await createClub(request, 'test-an13')
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-an13-'))
  let deleted = false
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const today = calendarDate()
    const series = await weeklySeries(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening AN13',
      type: 'training',
      weekday: weekdayOf(addDays(today, 2)),
      start: '17:00',
      end: '18:30',
    })
    const session = upcoming(series.sessions)[0]

    // (1) The erasure of an adult participant.
    const former = await createPerson(request, admin, {
      firstName: 'Bartek',
      lastName: 'Dawny',
      birthDate: birthDateTurning(25),
    })
    await addMembership(request, admin, {
      groupId: family.zaki,
      personId: former,
      role: 'participant',
      validFrom: addDays(today, -30),
    })
    const notice = await createNotice(request, admin, {
      personId: former,
      kind: 'range',
      startsOn: addDays(today, 1),
      endsOn: addDays(today, 3),
      category: 'injury',
      note: 'Zgłoszone telefonicznie',
    })
    expect(notice.status, JSON.stringify(notice.body)).toBe(201)
    expect(notice.body?.coveredSessions).toEqual([session.id])
    expect(await noticeCount(club.tenant.tenantId, former)).toBe(1)
    const lastDay = today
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
    const anonymized = await call<{ audit?: { erasedRecords?: { kind: string; ids: string[] }[] } }>(
      request,
      'POST',
      `/api/people/persons/${former}/anonymize`,
      admin,
      {
        data: { requestId: String(recorded.body?.id), confirmLastName: 'Dawny' },
        headers: { [OPTIMISTIC_LOCK_HEADER]: await personVersion(request, admin, former) },
      },
    )
    expect(anonymized.status, JSON.stringify(anonymized.body)).toBe(200)
    expect(await noticeCount(club.tenant.tenantId, former)).toBe(0)
    const unlinked = await withClient(async (client) => {
      const result = await client.query<{ count: string }>(
        `select count(*)::text as count from activities_attendances where tenant_id = $1 and absence_notice_id = $2`,
        [club.tenant.tenantId, String(notice.body?.id)],
      )
      return Number(result.rows[0]?.count ?? 0)
    })
    expect(unlinked).toBe(0)

    // (2) The club's export holds its notices; the deletion leaves none.
    const kept = await createNotice(request, family.guardian.token, {
      personId: family.younger.personId,
      kind: 'open',
      startsOn: addDays(today, 1),
      category: 'illness',
      note: 'Grypa',
    })
    expect(kept.status, JSON.stringify(kept.body)).toBe(201)
    expect((await attendanceRowsOf(club, family.younger.personId, [session.id])).get(session.id)).toMatchObject({
      absence_notice_id: kept.body?.id,
    })
    const slug = `an13-${uniqueSuffix()}`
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
    expect(activities.activities_absence_notices).toEqual([
      expect.objectContaining({ id: kept.body?.id, category: 'illness', note: 'Grypa', status: 'active' }),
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
    expect(await noticeCount(club.tenant.tenantId)).toBe(0)
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
    if (!deleted) await club.cleanup()
  }
})
