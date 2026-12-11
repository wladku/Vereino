import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import JSZip from 'jszip'
import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { call, uniqueSuffix } from '../_fixtures/club'
import { clubCoreCli, createCliClub, operatorSession, removeCliClub, type CliClub } from '../_fixtures/pilot-register'

// TEST-CR08 (operator CRM spec *Integration Coverage*, REQ-CR11, CR-AC-09, Q-CR13; #1444): with the `customers` and
// `feature_toggles` modules enabled, `club_core export-club` and `delete-club` still run on a club made by
// `club_core create-club` (no table left uncovered). The club's tenant holds only the upstream CRM seed configuration
// (the default pipeline, dictionaries) and no CRM record of a person or a company; the archive carries that
// configuration under `customers`; after the deletion no `customer_*` row of the club is left, and the operator's CRM
// is untouched.
test.describe.configure({ timeout: 600_000 })

/** Rows of the club's tenant in every `customer_*` table that has a `tenant_id`, by table. */
async function customerRowsOf(tenantId: string): Promise<Record<string, number>> {
  return withClient(async (client) => {
    const { rows: tables } = await client.query<{ table_name: string }>(
      `select table_name from information_schema.columns
        where table_schema = 'public' and column_name = 'tenant_id' and table_name like 'customer\\_%'`,
    )
    const counts: Record<string, number> = {}
    for (const { table_name: table } of tables) {
      const { rows } = await client.query<{ n: string }>(`select count(*) as n from "${table}" where tenant_id = $1`, [
        tenantId,
      ])
      const n = Number(rows[0]?.n ?? 0)
      if (n > 0) counts[table] = n
    }
    return counts
  })
}

test('TEST-CR08 export-club and delete-club run with the CRM enabled', async ({ request }) => {
  const { init, token: operator } = await operatorSession(request)
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-cr08-'))
  let club: CliClub | null = null
  try {
    // The operator's CRM holds a company; it must survive the club's deletion.
    const marker = `CR08 Delfin ${uniqueSuffix()}`
    const company = await call<{ id: string }>(request, 'POST', '/api/customers/companies', operator, {
      data: { displayName: marker },
    })
    expect(company.status, JSON.stringify(company.body)).toBe(201)
    const operatorBefore = await customerRowsOf(init.tenantId)

    club = createCliClub('cr08')
    const seeded = await customerRowsOf(club.tenantId)
    // Only the upstream seed configuration: no record of a person, a company, a deal or a note.
    expect(seeded.customer_pipelines, JSON.stringify(seeded)).toBeGreaterThan(0)
    for (const table of [
      'customer_entities',
      'customer_people',
      'customer_companies',
      'customer_deals',
      'customer_interactions',
      'customer_comments',
    ]) {
      expect(seeded[table] ?? 0, table).toBe(0)
    }

    const archive = path.join(work, 'club.zip')
    const exported = clubCoreCli(['export-club', '--slug', club.slug, '--out', archive])
    expect(exported.exitCode, `${JSON.stringify(exported.output)} ${exported.stderr}`).toBe(0)
    expect(exported.output).toMatchObject({ status: 'exported' })
    const zip = await JSZip.loadAsync(fs.readFileSync(archive))
    const customers = JSON.parse(
      await (zip.file('data/customers.json') as JSZip.JSZipObject).async('string'),
    ) as Record<string, unknown[]>
    expect(customers.customer_pipelines?.length ?? 0).toBe(seeded.customer_pipelines)
    expect(customers.customer_entities ?? []).toEqual([])

    expect(clubCoreCli(['offboard-club', '--slug', club.slug]).output).toMatchObject({ status: 'offboarded' })
    await withClient((client) =>
      client.query(
        `update club_core_club_settings set offboarding_delete_after = now() - interval '1 minute' where tenant_id = $1`,
        [club?.tenantId],
      ),
    )
    const dryRun = clubCoreCli(['delete-club', '--slug', club.slug, '--confirm', club.slug, '--dry-run'])
    expect(dryRun.exitCode, `${JSON.stringify(dryRun.output)} ${dryRun.stderr}`).toBe(0)
    expect(await customerRowsOf(club.tenantId)).toEqual(seeded)
    const deleted = clubCoreCli(['delete-club', '--slug', club.slug, '--confirm', club.slug])
    expect(deleted.exitCode, `${JSON.stringify(deleted.output)} ${deleted.stderr}`).toBe(0)
    expect(deleted.output).toMatchObject({ status: 'deleted' })
    expect(await customerRowsOf(club.tenantId)).toEqual({})

    // The operator's CRM is untouched.
    expect(await customerRowsOf(init.tenantId)).toEqual(operatorBefore)
    const list = await call(request, 'GET', '/api/customers/companies', operator)
    expect(JSON.stringify(list.body)).toContain(marker)
  } finally {
    if (club) await removeCliClub(request, club)
    fs.rmSync(work, { recursive: true, force: true })
  }
})
