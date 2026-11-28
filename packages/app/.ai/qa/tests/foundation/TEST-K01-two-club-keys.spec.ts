import { expect, test } from '@playwright/test'
import { decryptWithAesGcm } from '@open-mercato/shared/lib/encryption/aes'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { createClub, createPerson, getPerson } from '../_fixtures/club'
import { HAS_VAULT, encryptionKeys, fingerprint, storedKey } from '../_fixtures/key-store'

// TEST-K01 (key-store spec #740, REQ-K01, BR-K1, AC-K01): two clubs on one instance in `vault` mode each get their
// own data-encryption key in Vault. Their fingerprints differ, club A's PESEL ciphertext opens under A's key and not
// under B's (and the reverse), each club reads its own person through the API, and `encryption-keys status` and
// `verify` report the key as stored with every encrypted value of the club opening under it.
test.describe.configure({ timeout: 600_000 })

// Synthetic numbers with valid check digits (engineering standards S5.9: no real PESEL in test data).
const PESEL_A = '90010100009'
const PESEL_B = '85020300017'

async function rawPesel(id: string): Promise<string> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ pesel: string }>('select pesel from people_persons where id = $1', [id])
    return rows[0].pesel
  })
}

test('TEST-K01 two clubs have different keys in Vault and cannot read each other', async ({ request }) => {
  expect(HAS_VAULT, 'needs the key store of the runner: unset VEREINO_IT_KEY_STORE').toBe(true)
  const clubA = await createClub(request, 'test-k01-a')
  const clubB = await createClub(request, 'test-k01-b')
  try {
    const personA = await createPerson(request, clubA.adminToken, {
      firstName: 'Anna',
      lastName: 'Klucz',
      pesel: PESEL_A,
    })
    const personB = await createPerson(request, clubB.adminToken, {
      firstName: 'Bartek',
      lastName: 'Klucz',
      pesel: PESEL_B,
    })

    const keyA = await storedKey(clubA.tenant.tenantId)
    const keyB = await storedKey(clubB.tenant.tenantId)
    expect(keyA).toBeTruthy()
    expect(keyB).toBeTruthy()
    expect(fingerprint(String(keyA))).not.toBe(fingerprint(String(keyB)))

    const cipherA = await rawPesel(personA)
    const cipherB = await rawPesel(personB)
    expect(cipherA).not.toBe(PESEL_A)
    expect(decryptWithAesGcm(cipherA, String(keyA))).toBe(PESEL_A)
    expect(decryptWithAesGcm(cipherA, String(keyB))).toBeNull()
    expect(decryptWithAesGcm(cipherB, String(keyB))).toBe(PESEL_B)
    expect(decryptWithAesGcm(cipherB, String(keyA))).toBeNull()

    expect((await getPerson(request, clubA.adminToken, personA)).body?.pesel).toBe(PESEL_A)
    expect((await getPerson(request, clubB.adminToken, personB)).body?.pesel).toBe(PESEL_B)

    const status = encryptionKeys(['status', '--tenant', clubA.tenant.tenantId])
    expect(status.exitCode, JSON.stringify(status.output)).toBe(0)
    expect(status.output).toMatchObject({
      status: 'ok',
      mode: 'vault',
      vault: { health: 'ready', tokenExpiringSoon: false },
      tenants: [{ tenantId: clubA.tenant.tenantId, key: 'stored', fingerprint: fingerprint(String(keyA)) }],
    })

    const verify = encryptionKeys(['verify', '--tenant', clubB.tenant.tenantId])
    expect(verify.exitCode, JSON.stringify(verify.output)).toBe(0)
    const tenant = (verify.output?.tenants as Array<Record<string, number>>)[0]
    expect(tenant).toMatchObject({ key: 'stored', fails: 0 })
    expect(tenant.decrypts).toBeGreaterThanOrEqual(2)
  } finally {
    await clubA.cleanup()
    await clubB.cleanup()
  }
})
