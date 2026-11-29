import { spawn } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { Client } from 'pg'
import { APP_ROOT, createClub, type Club } from '../_fixtures/club'

// Issue #911: since Open Mercato 0.10.1 `query_index`'s `buildIndexDoc` reads `entity_translations` for every record it
// indexes. Without the platform `translations` module that table was missing, so every index build rolled back to a
// savepoint, wrote an indexer error row `query_index:build-index-doc:translations` and logged a stack trace. With the
// module enabled (owner decision 2026-11-29, option 1) the table exists and the read returns no row. The test runs a
// forced reindex of a new club's people and users and checks the index rows, the command's output and the error log.
test.describe.configure({ timeout: 600_000 })

const TRANSLATIONS_HANDLER = 'query_index:build-index-doc:translations'
const ENTITIES = ['people:person', 'auth:user']

/** Runs `yarn mercato <args>` and resolves with its exit code and everything it printed on stdout and stderr. */
function runMercato(args: string[]): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn('yarn', ['mercato', ...args], {
      cwd: APP_ROOT,
      env: process.env,
      shell: process.platform === 'win32',
    })
    let output = ''
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString()
    })
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString()
    })
    child.on('error', reject)
    child.on('close', (code) => {
      resolve({ code, output })
    })
  })
}

test('ISSUE-911 an index build reads entity_translations without an error', async ({ request }) => {
  let club: Club | null = null
  const db = new Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  try {
    club = await createClub(request, 'issue-911')
    const { tenantId, organizationId } = club.tenant

    const table = await db.query<{ name: string | null }>(
      `select to_regclass('public.entity_translations')::text as name`,
    )
    expect(table.rows[0]?.name).toBe('entity_translations')

    for (const entity of ENTITIES) {
      const run = await runMercato([
        'query_index',
        'reindex',
        '--entity',
        entity,
        '--tenant',
        tenantId,
        '--org',
        organizationId,
        '--force',
      ])
      expect(run.code, run.output).toBe(0)
      expect(run.output).not.toContain('entity_translations')
      expect(run.output).not.toContain(TRANSLATIONS_HANDLER)
    }

    const indexed = await db.query<{ entity_type: string; rows: number }>(
      `select entity_type, count(*)::int as rows from entity_indexes
        where tenant_id = $1 and entity_type = any($2::text[]) and deleted_at is null group by entity_type`,
      [tenantId, ENTITIES],
    )
    const counts = Object.fromEntries(indexed.rows.map((row) => [row.entity_type, row.rows]))
    for (const entity of ENTITIES) expect(counts[entity] ?? 0, entity).toBeGreaterThan(0)

    // Instance-wide on purpose: no index build of this run, the club set-up's included, may have written one.
    const errors = await db.query<{ rows: number }>(
      `select count(*)::int as rows from indexer_error_logs where handler = $1`,
      [TRANSLATIONS_HANDLER],
    )
    expect(errors.rows[0]?.rows).toBe(0)
  } finally {
    await db.end()
    await club?.cleanup()
  }
})
