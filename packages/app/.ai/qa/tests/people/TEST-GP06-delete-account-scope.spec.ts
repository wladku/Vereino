import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { clubAtAddress, memberWithPassword, type ClubAccount, type ClubAtAddress } from '../_fixtures/account-links'
import { getAuthToken } from '../_fixtures/auth'
import { call, testEmailFor } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { requestWithHost } from '../_fixtures/host-request'

// Google Play spec phase 2 (E40-S03, #1192; REQ-GP06, GP-AC-07, DD-GP06): TEST-GP06 — "Delete account" takes its scope
// from the token only. A second app process with a club domain serves clubs A and B at their own addresses. A member of
// club A calls `GET` and `DELETE /api/people/me/account` on club B's address with club A's token: club B's users,
// persons and departure requests stay exactly as they were and club B's member still signs in; the only possible
// effect is on the caller's own login in club A. (The isolation inventory's `GET` probe runs in
// `ISSUE-628-cross-club-isolation`; `DELETE` is exempt there because it would delete the probing user.)
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp()
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'gp06a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'gp06b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

/** A member with a password and a token, once the role sync has given the account `people.self`. */
async function signedInMember(request: APIRequestContext, at: ClubAtAddress, firstName: string) {
  const member: ClubAccount = await memberWithPassword(request, at, testEmailFor(firstName), firstName)
  let token = ''
  await expect
    .poll(
      async () => {
        token = await getAuthToken(request, member.email, member.password)
        return (await call(request, 'GET', '/api/people/me/account', token)).status
      },
      { timeout: 30_000 },
    )
    .toBe(200)
  return { ...member, token }
}

/** What club B holds: its users, its live persons and their account links, its departure requests. */
async function clubFacts(at: ClubAtAddress) {
  return withClient(async (client) => {
    const users = await client.query<{ id: string }>(
      'select id from users where tenant_id = $1 and deleted_at is null order by id',
      [at.tenantId],
    )
    const persons = await client.query<{ id: string; user_id: string | null }>(
      'select id, user_id from people_persons where tenant_id = $1 and deleted_at is null order by id',
      [at.tenantId],
    )
    const requests = await client.query<{ id: string }>(
      'select id from people_departure_requests where tenant_id = $1 order by id',
      [at.tenantId],
    )
    return { users: users.rows, persons: persons.rows, requests: requests.rows }
  })
}

async function userExists(userId: string): Promise<boolean> {
  return withClient(async (client) => {
    const result = await client.query('select 1 from users where id = $1 and deleted_at is null', [userId])
    return (result.rowCount ?? 0) > 0
  })
}

test('TEST-GP06 a club A token on club B address changes nothing in club B', async ({ request }) => {
  const alicja = await signedInMember(request, clubA, 'Alicja')
  const bartek = await signedInMember(request, clubB, 'Bartek')
  const before = await clubFacts(clubB)
  const hostB = new URL(clubB.origin).host
  const auth = { authorization: `Bearer ${alicja.token}` }

  const read = await requestWithHost(app.port, hostB, 'GET', '/api/people/me/account', { headers: auth })
  expect(read.status).toBeLessThan(500)
  for (const id of [...before.users.map((row) => row.id), ...before.persons.map((row) => row.id)]) {
    expect(read.body).not.toContain(id)
  }

  const deleted = await requestWithHost(app.port, hostB, 'DELETE', '/api/people/me/account', {
    headers: auth,
    json: { confirm: 'USUŃ', requestErasure: true },
  })
  expect(deleted.status, deleted.body).toBeLessThan(500)

  // Club B is untouched and its member still works.
  expect(await clubFacts(clubB)).toEqual(before)
  expect(await userExists(bartek.userId)).toBe(true)
  expect((await call(request, 'GET', '/api/people/me', bartek.token)).status).toBe(200)

  // The only possible effect is on Alicja's own login in club A.
  if (deleted.status === 200) {
    expect(await userExists(alicja.userId)).toBe(false)
  } else {
    expect(await userExists(alicja.userId)).toBe(true)
  }
})
