import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { uniqueSuffix } from '../_fixtures/club'
import {
  HAS_VAULT,
  VAULT_ADMIN_TOKEN,
  cli,
  cliEnv,
  createClubCli,
  encryptionKeys,
  fingerprint,
  storedKey,
  vault,
} from '../_fixtures/key-store'

// TEST-K02 (key-store spec #740, REQ-K03, DD-K05, J-K02, AC-K03): `club_core delete-club` destroys the club's key.
// Without the operator token (`VAULT_ADMIN_TOKEN`) the deletion is refused before step 1 and nothing is deleted. With
// it, step 5 deletes every version of the club's key: Vault answers 404 for its data and metadata, and the club's rows
// copied before the deletion — what a backup holds — no longer decrypt (`encryption-keys verify` reports them as
// failing, none decrypting). Another club's key and data are untouched, and a repeated run reports the key absent.
test.describe.configure({ timeout: 900_000 })

async function moveDeletionDate(tenantId: string): Promise<void> {
  await withClient((client) =>
    client.query(
      `update club_core_club_settings set offboarding_delete_after = now() - interval '1 minute' where tenant_id = $1`,
      [tenantId],
    ),
  )
}

async function personCount(tenantId: string): Promise<number> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ count: string }>(
      'select count(*)::text as count from people_persons where tenant_id = $1',
      [tenantId],
    )
    return Number(rows[0]?.count ?? 0)
  })
}

test('TEST-K02 delete-club destroys the club key and its copied ciphertext stops decrypting', async () => {
  expect(HAS_VAULT, 'needs the key store of the runner: unset VEREINO_IT_KEY_STORE').toBe(true)
  const suffix = uniqueSuffix()
  const clubA = createClubCli(`k02-a-${suffix}`)
  const clubB = createClubCli(`k02-b-${suffix}`)
  try {
    const keyA = await storedKey(clubA.tenantId)
    const keyB = await storedKey(clubB.tenantId)
    expect(keyA).toBeTruthy()
    expect(keyB).toBeTruthy()
    expect(await personCount(clubA.tenantId)).toBeGreaterThanOrEqual(1)

    // What a backup keeps: a copy of the club's encrypted rows taken before the deletion. Held in memory, not in a
    // table: a table with a `tenant_id` column that no module lists makes `delete-club` refuse (`tables_not_covered`).
    const copied = await withClient(async (client) => {
      const { rows } = await client.query<{ rows: unknown }>(
        `select coalesce(json_agg(p), '[]'::json) as rows from people_persons p where tenant_id = $1`,
        [clubA.tenantId],
      )
      return JSON.stringify(rows[0].rows)
    })

    expect(cli(['club_core', 'offboard-club', '--slug', clubA.slug]).exitCode).toBe(0)
    await moveDeletionDate(clubA.tenantId)

    // Without the operator token: refused before anything is deleted.
    const withoutToken = cli(['club_core', 'delete-club', '--slug', clubA.slug, '--confirm', clubA.slug])
    expect(withoutToken.exitCode).toBe(1)
    expect(withoutToken.output).toEqual({ status: 'refused', reason: 'key_store_token_missing' })
    expect(await personCount(clubA.tenantId)).toBeGreaterThanOrEqual(1)
    expect(await storedKey(clubA.tenantId)).toBe(keyA)

    const admin = cliEnv({ VAULT_ADMIN_TOKEN })
    const dry = cli(['club_core', 'delete-club', '--slug', clubA.slug, '--confirm', clubA.slug, '--dry-run'], admin)
    expect(dry.output).toMatchObject({
      status: 'dry-run',
      encryptionKey: 'would delete',
      fingerprint: fingerprint(String(keyA)),
    })
    expect(await storedKey(clubA.tenantId)).toBe(keyA)

    const deleted = cli(['club_core', 'delete-club', '--slug', clubA.slug, '--confirm', clubA.slug], admin)
    expect(deleted.exitCode, `${JSON.stringify(deleted.output)} ${deleted.stderr.slice(-2000)}`).toBe(0)
    expect(deleted.output).toMatchObject({
      status: 'deleted',
      encryptionKey: 'deleted',
      fingerprint: fingerprint(String(keyA)),
    })
    expect((await vault('GET', `secret/data/tenant_key_${clubA.tenantId}`)).status).toBe(404)
    expect((await vault('GET', `secret/metadata/tenant_key_${clubA.tenantId}`)).status).toBe(404)
    expect(await personCount(clubA.tenantId)).toBe(0)

    // The copied ciphertext (a backup's rows) back in place: no key opens it any more.
    await withClient((client) =>
      client.query(`insert into people_persons select * from json_populate_recordset(null::people_persons, $1::json)`, [
        copied,
      ]),
    )
    const verify = encryptionKeys(['verify', '--tenant', clubA.tenantId])
    expect(verify.exitCode).toBe(1)
    const tenant = (verify.output?.tenants as Array<Record<string, number | string>>)[0]
    expect(tenant).toMatchObject({ key: 'missing', decrypts: 0 })
    expect(Number(tenant.fails)).toBeGreaterThanOrEqual(1)

    // The other club is untouched.
    expect(await storedKey(clubB.tenantId)).toBe(keyB)
    const verifyB = encryptionKeys(['verify', '--club', clubB.slug])
    expect(verifyB.exitCode, JSON.stringify(verifyB.output)).toBe(0)
    expect(verifyB.output).toMatchObject({ status: 'ok', tenants: [{ key: 'stored', fails: 0 }] })

    // A repeated run finds the club deleted and its key already gone.
    const again = cli(['club_core', 'delete-club', '--slug', clubA.slug, '--confirm', clubA.slug], admin)
    expect(again.output).toMatchObject({ status: 'already_deleted', encryptionKey: 'absent' })
  } finally {
    await withClient((client) => client.query(`delete from people_persons where tenant_id = $1`, [clubA.tenantId]))
  }
})
