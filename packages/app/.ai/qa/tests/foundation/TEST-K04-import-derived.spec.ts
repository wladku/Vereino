import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { uniqueSuffix } from '../_fixtures/club'
import {
  HAS_VAULT,
  VAULT_ADDR,
  VAULT_ADMIN_TOKEN,
  createClubCli,
  derivedEnv,
  encryptionKeys,
  fingerprint,
  storedKey,
  vault,
} from '../_fixtures/key-store'

// TEST-K04 (key-store spec #740, REQ-K02, DD-K02, J-K01, AC-K02): the cutover's key import. A club created by a
// process still on derived keys (fallback secret, no Vault) has no key in Vault: `status` in vault mode reports it
// `missing`. `import-derived` refuses a run with `VAULT_ADDR` set, its dry run writes nothing, the real run imports the
// derived key byte for byte and a second run reports `present`; `verify` in vault mode then opens every encrypted value
// of the club with the key from Vault — nothing was re-encrypted. A different key already stored for a second club is
// a `conflict` that stops the run and is never overwritten.
test.describe.configure({ timeout: 900_000 })

const importEnv = (extra: Record<string, string | null> = {}) =>
  derivedEnv({ VEREINO_KEY_IMPORT_VAULT_ADDR: VAULT_ADDR, VEREINO_KEY_IMPORT_VAULT_TOKEN: VAULT_ADMIN_TOKEN, ...extra })

test('TEST-K04 import-derived moves a derived key into Vault without rewriting data', async () => {
  expect(HAS_VAULT, 'needs the key store of the runner: unset VEREINO_IT_KEY_STORE').toBe(true)
  const suffix = uniqueSuffix()
  // Created before the cutover: every encrypted column is sealed under the key derived from the fallback secret.
  const club = createClubCli(`k04-a-${suffix}`, derivedEnv())
  expect(await storedKey(club.tenantId)).toBeNull()

  const before = encryptionKeys(['status', '--tenant', club.tenantId])
  expect(before.exitCode).toBe(1)
  expect(before.output).toMatchObject({ status: 'attention', tenants: [{ tenantId: club.tenantId, key: 'missing' }] })

  // The source must be the derived key: a run that could reach Vault through the platform is refused.
  const wrongSource = encryptionKeys(['import-derived', '--tenant', club.tenantId], importEnv({ VAULT_ADDR }))
  expect(wrongSource.exitCode).toBe(1)
  expect(wrongSource.output).toEqual({ status: 'refused', reason: 'vault_variables_set' })

  const dry = encryptionKeys(['import-derived', '--club', club.slug, '--dry-run'], importEnv())
  expect(dry.exitCode, JSON.stringify(dry.output)).toBe(0)
  expect(dry.output).toMatchObject({
    status: 'ok',
    dryRun: true,
    tenants: [{ slug: club.slug, result: 'would import' }],
  })
  expect(await storedKey(club.tenantId)).toBeNull()

  const imported = encryptionKeys(['import-derived', '--club', club.slug], importEnv())
  expect(imported.exitCode, JSON.stringify(imported.output)).toBe(0)
  const row = (imported.output?.tenants as Array<Record<string, string>>)[0]
  expect(row).toMatchObject({ slug: club.slug, tenantId: club.tenantId, result: 'imported' })
  const key = await storedKey(club.tenantId)
  expect(row.fingerprint).toBe(fingerprint(String(key)))

  const again = encryptionKeys(['import-derived', '--tenant', club.tenantId], importEnv())
  expect(again.output).toMatchObject({ status: 'ok', tenants: [{ result: 'present', fingerprint: row.fingerprint }] })

  // The app's configuration now reads the same bytes from Vault: every encrypted value of the club opens.
  const verify = encryptionKeys(['verify', '--club', club.slug])
  expect(verify.exitCode, JSON.stringify(verify.output)).toBe(0)
  const checked = (verify.output?.tenants as Array<Record<string, number | string>>)[0]
  expect(checked).toMatchObject({ key: 'stored', fingerprint: row.fingerprint, fails: 0 })
  expect(Number(checked.decrypts)).toBeGreaterThanOrEqual(1)
  const after = encryptionKeys(['status', '--tenant', club.tenantId])
  expect(after.output).toMatchObject({ status: 'ok', tenants: [{ key: 'stored', fingerprint: row.fingerprint }] })

  // A different key already stored: conflict, the run stops, the stored key stays.
  const other = createClubCli(`k04-b-${suffix}`, derivedEnv())
  const foreign = randomBytes(32).toString('base64')
  const written = await vault('POST', `secret/data/tenant_key_${other.tenantId}`, undefined, {
    data: { key: foreign },
    options: { cas: 0 },
  })
  expect(written.status).toBe(200)
  const conflict = encryptionKeys(['import-derived', '--tenant', other.tenantId], importEnv())
  expect(conflict.exitCode).toBe(1)
  expect(conflict.output).toMatchObject({
    status: 'conflict',
    tenants: [{ tenantId: other.tenantId, result: 'conflict', storedFingerprint: fingerprint(foreign) }],
  })
  expect(await storedKey(other.tenantId)).toBe(foreign)
  // That club's data stays sealed under its derived key, which Vault does not hold: `verify` reports the failures.
  const broken = encryptionKeys(['verify', '--tenant', other.tenantId])
  expect(broken.exitCode).toBe(1)
  expect((broken.output?.tenants as Array<Record<string, number>>)[0].fails).toBeGreaterThanOrEqual(1)
})
