import { expect, test } from '@playwright/test'
import { OPTIMISTIC_LOCK_HEADER, call, createClub, createPerson, getPerson } from '../_fixtures/club'
import { HAS_VAULT, cliEnv, encryptionKeys, fingerprint, storedKey, vault } from '../_fixtures/key-store'

// TEST-K03 (key-store spec #740, REQ-K05, DD-K06, AC-K05): the key store rotates without downtime. While a loop of
// API writes and reads of an encrypted field runs in two clubs, Vault's barrier key is rotated (`sys/rotate`, what
// `vault operator rotate` calls): no request fails, the clubs' keys keep their fingerprints and every value reads
// back. Then a second app token is created, a process using it reads every key (`encryption-keys status` and
// `verify`), and revoking it locks that process out at once — the order of the yearly token swap (new token, deploy,
// revoke the old one); the restart of a real deploy is covered by the runbook drill.
test.describe.configure({ timeout: 900_000 })

test('TEST-K03 barrier rotation and a token swap run without a failed request', async ({ request }) => {
  expect(HAS_VAULT, 'needs the key store of the runner: unset VEREINO_IT_KEY_STORE').toBe(true)
  const clubs = [await createClub(request, 'test-k03-a'), await createClub(request, 'test-k03-b')]
  try {
    const people = []
    for (const club of clubs) {
      people.push({
        club,
        id: await createPerson(request, club.adminToken, { firstName: 'Rota', lastName: 'Cja', notes: 'n-0' }),
      })
    }
    const fingerprints = await Promise.all(
      clubs.map(async (club) => fingerprint(String(await storedKey(club.tenant.tenantId)))),
    )

    const failures: string[] = []
    let round = 0
    let running = true
    const loop = (async () => {
      while (running) {
        round += 1
        for (const { club, id } of people) {
          const current = await getPerson(request, club.adminToken, id)
          if (current.status !== 200) failures.push(`GET ${String(current.status)}`)
          const notes = `n-${String(round)}`
          const saved = await call(request, 'PUT', '/api/people/persons', club.adminToken, {
            data: { id, notes },
            headers: { [OPTIMISTIC_LOCK_HEADER]: String(current.body?.updatedAt) },
          })
          if (saved.status !== 200) failures.push(`PUT ${String(saved.status)} ${JSON.stringify(saved.body)}`)
          const read = await getPerson(request, club.adminToken, id)
          if (read.body?.notes !== notes) failures.push(`read back ${String(read.body?.notes)} != ${notes}`)
        }
      }
    })()

    const before = await vault('GET', 'sys/key-status')
    expect(before.status).toBe(200)
    const rotated = await vault('POST', 'sys/rotate')
    expect(rotated.status).toBe(204)
    const after = await vault('GET', 'sys/key-status')
    expect(Number(after.body?.term)).toBe(Number(before.body?.term) + 1)

    // A second app token, as the yearly swap creates it; a process using it reads every key of both clubs.
    const created = await vault('POST', 'auth/token/create', undefined, {
      policies: ['vereino-app'],
      ttl: '9600h',
      no_parent: true,
      display_name: 'vereino-app-k03',
    })
    expect(created.status).toBe(200)
    const auth = created.body?.auth as { client_token: string; accessor: string }
    const withNewToken = cliEnv({ VAULT_TOKEN: auth.client_token })
    for (const [index, club] of clubs.entries()) {
      const status = encryptionKeys(['status', '--tenant', club.tenant.tenantId], withNewToken)
      expect(status.exitCode, JSON.stringify(status.output)).toBe(0)
      expect(status.output).toMatchObject({ tenants: [{ key: 'stored', fingerprint: fingerprints[index] }] })
      const verify = encryptionKeys(['verify', '--tenant', club.tenant.tenantId], withNewToken)
      expect(verify.output).toMatchObject({ status: 'ok', tenants: [{ fails: 0 }] })
    }
    // Revoked: a process still on that token is locked out (the old token after a swap).
    expect((await vault('POST', 'auth/token/revoke-accessor', undefined, { accessor: auth.accessor })).status).toBe(204)
    const revoked = encryptionKeys(['status', '--tenant', clubs[0].tenant.tenantId], withNewToken)
    expect(revoked.exitCode).toBe(1)

    // Let the loop run a few more rounds on the rotated barrier, then stop it.
    const roundsAtRotation = round
    await expect.poll(() => round, { timeout: 60_000 }).toBeGreaterThan(roundsAtRotation + 3)
    running = false
    await loop
    expect(failures).toEqual([])
    for (const [index, club] of clubs.entries()) {
      expect(fingerprint(String(await storedKey(club.tenant.tenantId)))).toBe(fingerprints[index])
    }
  } finally {
    for (const club of clubs) await club.cleanup()
  }
})
