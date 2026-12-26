import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { familyFor } from '../_fixtures/attendance'
import { calendarDate, createClub, mercato, uniqueSuffix } from '../_fixtures/club'
import { documentOf, exportPerson, section } from '../_fixtures/data-export'
import { updateClubSettings } from '../_fixtures/members'
import { createWeek, plusDays } from '../_fixtures/plan'

// Season plan and inspection pack spec TEST-SP08 (*Data Model* → data protection: `training_plan_weeks` is in the
// club tables, the person data export carries the weeks a person wrote; #2027). Club A's coach plans two weeks of Żaki:
// the coach's person data export lists both in `training_plan_weeks` (another person's lists none);
// `club_core export-club` writes them into `data/training.json`; `delete-club` after the notice counts them in its dry
// run and leaves no row of club A in `training_plan_weeks`, while club B's week stays.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

async function planRows(tenantId: string): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query<{ count: string }>(
      'select count(*)::text as count from training_plan_weeks where tenant_id = $1',
      [tenantId],
    )
    return Number(result.rows[0]?.count ?? 0)
  })
}

test('TEST-SP08 the club export and deletion and the person export include the season plan', async ({ request }) => {
  test.setTimeout(600_000)
  const clubA = await createClub(request, 'test-sp08-a')
  const clubB = await createClub(request, 'test-sp08-b')
  let deleted = false
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-sp08-'))
  try {
    const familyA = await familyFor(request, clubA)
    const familyB = await familyFor(request, clubB)
    const day = calendarDate(7)
    const ids: string[] = []
    for (const [offset, theme] of [
      [0, 'Eksport pierwszy'],
      [7, 'Eksport drugi'],
    ] as const) {
      const week = await createWeek(request, familyA.coach.token, {
        groupId: familyA.zaki,
        weekStart: plusDays(day, offset),
        theme,
      })
      expect(week.status, JSON.stringify(week.body)).toBe(201)
      ids.push(String(week.body?.id))
    }
    const weekB = await createWeek(request, familyB.coach.token, {
      groupId: familyB.zaki,
      weekStart: day,
      theme: 'Klub B',
    })
    expect(weekB.status).toBe(201)

    // --- The person data export ---
    const exported = documentOf(await exportPerson(request, clubA.adminToken, familyA.coach.personId))
    const weeks = section(exported, 'training_plan_weeks')
    expect(weeks).toMatchObject({ module: 'training', portable: true })
    expect(weeks.rows.map((row) => row.id).sort()).toEqual([...ids].sort())
    expect(weeks.rows.find((row) => row.id === ids[0])).toMatchObject({
      theme: 'Eksport pierwszy',
      groupId: familyA.zaki,
    })
    const other = documentOf(await exportPerson(request, clubA.adminToken, familyA.academyCoordinator.personId))
    expect(section(other, 'training_plan_weeks').rows).toEqual([])

    // --- The club export (after the notice, as TEST-M07) ---
    const slug = `it-sp08-${uniqueSuffix()}`
    const saved = await updateClubSettings(request, clubA.adminToken, { publicSlug: slug })
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect(mercato(['club_core', 'offboard-club', '--slug', slug])).toMatchObject({ status: 'offboarded' })
    const archive = path.join(work, 'club.zip')
    expect(mercato(['club_core', 'export-club', '--slug', slug, '--out', archive])).toMatchObject({
      status: 'exported',
    })
    const zip = await JSZip.loadAsync(fs.readFileSync(archive))
    const training = JSON.parse(await (zip.file('data/training.json') as JSZip.JSZipObject).async('string')) as Record<
      string,
      Record<string, unknown>[]
    >
    expect(training.training_plan_weeks.map((row) => row.id).sort()).toEqual([...ids].sort())

    // --- The club deletion after the notice ---
    await withClient((client) =>
      client.query(
        `update club_core_club_settings set offboarding_delete_after = now() - interval '1 minute' where tenant_id = $1`,
        [clubA.tenant.tenantId],
      ),
    )
    const operator = { VAULT_ADMIN_TOKEN: process.env.VEREINO_QA_VAULT_ADMIN_TOKEN ?? '' }
    const dry = mercato(['club_core', 'delete-club', '--slug', slug, '--confirm', slug, '--dry-run'], operator) as {
      tables?: { module: string; table: string; rows: number }[]
    }
    expect(dry.tables).toEqual(expect.arrayContaining([{ module: 'training', table: 'training_plan_weeks', rows: 2 }]))
    expect(mercato(['club_core', 'delete-club', '--slug', slug, '--confirm', slug], operator)).toMatchObject({
      status: 'deleted',
    })
    deleted = true
    expect(await planRows(clubA.tenant.tenantId)).toBe(0)
    expect(await planRows(clubB.tenant.tenantId)).toBe(1)
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
    if (!deleted) await clubA.cleanup()
    else await clubA.cleanup().catch(() => undefined)
    await clubB.cleanup()
  }
})
