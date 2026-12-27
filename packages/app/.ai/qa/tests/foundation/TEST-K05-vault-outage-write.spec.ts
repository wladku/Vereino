import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { APP_ROOT, call, createClub, uniqueSuffix } from '../_fixtures/club'
import { createIsolatedTenant } from '../_fixtures/tenant'
import { HAS_VAULT, cli, sealVault, unsealVault, vault } from '../_fixtures/key-store'
import { uiText } from '../_fixtures/ui-text'

const KEY_STORE_UNAVAILABLE = uiText('foundation.errors.key_store_unavailable')
// Since Open Mercato 0.11.0 the platform refuses first (`OM_ENCRYPTION_UNAVAILABLE_POLICY=reject`, the default): 503
// `ENCRYPTION_UNAVAILABLE` with the message key `api.errors.serviceUnavailable`, which the shell prints untranslated.
// Vereino's guard still answers `key_store_unavailable` for a write the platform lets through (#1930).
const PLATFORM_UNAVAILABLE = /api\.errors\.serviceUnavailable/
const REFUSED = new RegExp(`${KEY_STORE_UNAVAILABLE.source}|${PLATFORM_UNAVAILABLE.source}`)
const REFUSAL_CODES = ['key_store_unavailable', 'ENCRYPTION_UNAVAILABLE']

// TEST-K05 (key-store spec #740, DD-K12, Q-K04): a Vault fault never lets personal data be written in plaintext. In
// the installed platform a sealed Vault (every call answers 503) or a token Vault refuses (403) switches encryption off
// for writes; Vereino's guard refuses such a flush with 503 `key_store_unavailable` (0.11.0 refuses it itself first). A fresh process (the shell
// command `people bootstrap-admin`, which writes a person with encrypted names) is refused while Vault is sealed and
// while the app policy is withdrawn, leaves no row behind, and succeeds with ciphertext once Vault is back. The app
// process, which may still hold the club's key in its 15-minute cache, either refuses the save or stores ciphertext —
// never plaintext.
test.describe.configure({ timeout: 900_000 })

const APP_POLICY = fs.readFileSync(
  path.join(APP_ROOT, '..', '..', 'docker', 'vault', 'policies', 'vereino-app.hcl'),
  'utf8',
)

function bootstrapAdmin(scope: { tenantId: string; organizationId: string; userId: string }, lastName: string) {
  return cli([
    'people',
    'bootstrap-admin',
    '--tenant',
    scope.tenantId,
    '--org',
    scope.organizationId,
    '--user',
    scope.userId,
    '--first-name',
    'Olga',
    '--last-name',
    lastName,
  ])
}

async function personNames(tenantId: string): Promise<Array<{ first_name: string | null; last_name: string | null }>> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ first_name: string | null; last_name: string | null }>(
      'select first_name, last_name from people_persons where tenant_id = $1',
      [tenantId],
    )
    return rows
  })
}

test('TEST-K05 writes of encrypted fields fail closed while no key is reachable', async ({ request }) => {
  expect(HAS_VAULT, 'needs the key store of the runner: unset VEREINO_IT_KEY_STORE').toBe(true)
  const lastName = `Awaria${uniqueSuffix().replace(/[^a-z0-9]/gi, '')}`
  const tenant = await createIsolatedTenant(request, 'test-k05')
  const club = await createClub(request, 'test-k05-app')
  const scope = { tenantId: tenant.tenantId, organizationId: tenant.organizationId, userId: tenant.userId }
  let sealed = false
  let policyWithdrawn = false
  try {
    expect(cli(['entities', 'seed-encryption', '--tenant', tenant.tenantId]).exitCode).toBe(0)

    // Vault sealed: the command is refused and writes nothing.
    await sealVault()
    sealed = true
    const refused = bootstrapAdmin(scope, lastName)
    expect(refused.exitCode).not.toBe(0)
    // The shell prints the error's message (503 `ENCRYPTION_UNAVAILABLE` or `key_store_unavailable`).
    expect(refused.stderr).toMatch(REFUSED)
    expect(await personNames(tenant.tenantId)).toEqual([])

    // The app: refused (503) or stored encrypted with its cached key — never plaintext.
    const appSave = await call(request, 'POST', '/api/people/persons', club.adminToken, {
      data: { firstName: 'Ola', lastName, pesel: '90010100009' },
    })
    expect([201, 503]).toContain(appSave.status)
    if (appSave.status === 503) expect(REFUSAL_CODES).toContain(appSave.body?.code)
    for (const row of await personNames(club.tenant.tenantId)) expect(row.last_name).not.toBe(lastName)

    await unsealVault()
    sealed = false

    // The app token refused (403, as after a revocation): withdraw its policy for a moment.
    expect(
      (await vault('PUT', 'sys/policies/acl/vereino-app', undefined, { policy: '# withdrawn by TEST-K05' })).status,
    ).toBe(204)
    policyWithdrawn = true
    const denied = bootstrapAdmin(scope, lastName)
    expect(denied.exitCode).not.toBe(0)
    expect(denied.stderr).toMatch(REFUSED)
    expect(await personNames(tenant.tenantId)).toEqual([])
    expect((await vault('PUT', 'sys/policies/acl/vereino-app', undefined, { policy: APP_POLICY })).status).toBe(204)
    policyWithdrawn = false

    // Vault back: the same write succeeds, sealed under the tenant's key.
    const done = bootstrapAdmin(scope, lastName)
    expect(done.exitCode, done.stderr.slice(-2000)).toBe(0)
    const rows = await personNames(tenant.tenantId)
    expect(rows).toHaveLength(1)
    expect(rows[0].last_name).not.toBe(lastName)
    expect(String(rows[0].last_name)).toMatch(/^[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:v1$/)
  } finally {
    if (sealed) await unsealVault()
    if (policyWithdrawn) await vault('PUT', 'sys/policies/acl/vereino-app', undefined, { policy: APP_POLICY })
    await club.cleanup()
    await tenant.cleanup()
  }
})
