import http from 'node:http'
import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import {
  at,
  clubAtAddress,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  passwordHashOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { call, mercato, testEmailFor, uniqueSuffix } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { startOAuthFake, type OAuthFake } from '../foundation/identity/_fixtures/google-fake'
import { STATE_COOKIE, cleanHttp, roundTrip, sessionJar } from '../foundation/identity/_fixtures/identity'

// TEST-GA06 (guardian account spec phase 2, J-GA03, DD-GA06, BR-GA8, REQ-GA03, AC-GA03; #1140): guardian G is linked in
// clubs A and B. G changes the own password at A and the new hash is at B at once; the profile state names B as synced.
// The daily club job's retry copies a pending change, and never a later staff write at the source. B's administrator
// resets B's password: it stays at B only, and the profile state names B as not synced. G signs in with Google at B's
// address, with the Google link on A's user: the session is B's own user.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
let fake: OAuthFake
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  // The fake first: the second app process inherits the test Google client and reaches the same fake (TEST-S05).
  fake = await startOAuthFake()
  cleanups.push(() => fake.stop())
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'ga06a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'ga06b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

/** One GET without following redirects, sent to the loopback address with the URL's host in `Host` (as TEST-S05). */
function rawGet(
  target: string,
  cookie = '',
): Promise<{ status: number; location: string | null; cookies: Record<string, string> }> {
  const url = new URL(target)
  return new Promise((resolve, reject) => {
    const sent = http.request(
      {
        host: '127.0.0.1',
        port: url.port,
        path: `${url.pathname}${url.search}`,
        headers: { host: url.host, ...(cookie ? { cookie } : {}) },
      },
      (answer) => {
        answer.resume()
        const cookies: Record<string, string> = {}
        for (const header of answer.headers['set-cookie'] ?? []) {
          const pair = header.split(';')[0]
          const index = pair.indexOf('=')
          cookies[pair.slice(0, index)] = pair.slice(index + 1)
        }
        resolve({ status: answer.statusCode ?? 0, location: answer.headers.location ?? null, cookies })
      },
    )
    sent.on('error', reject)
    sent.end()
  })
}

/** The claims of a session JWT (its payload, not verified: the test only reads whom the club signed in). */
function claimsOf(jwt: string): { sub?: string; tenantId?: string; orgId?: string } {
  const payload = decodeURIComponent(jwt).split('.')[1] ?? ''
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub?: string; tenantId?: string }
}

type MeClub = { membershipId: string; current: boolean; passwordSynced: boolean; passwordSyncedAt: string | null }

async function otherClubState(request: Parameters<typeof at>[0], token: string): Promise<MeClub> {
  const me = await at<{ clubs: MeClub[] }>(request, 'GET', `${clubA.origin}/api/account_links/me`, { token })
  expect(me.status, JSON.stringify(me.body)).toBe(200)
  const other = me.body?.clubs.find((club) => !club.current)
  expect(other, JSON.stringify(me.body)).toBeTruthy()
  return other as MeClub
}

/** The daily club job's work for one club now (`account_links cleanup`), with the switch on as in the app. */
function cleanupClub(club: ClubAtAddress): { passwords?: number } {
  return mercato(['account_links', 'cleanup', '--tenant', club.tenantId, '--org', club.organizationId], {
    VEREINO_ACCOUNT_LINKS: '1',
    VEREINO_CLUB_DOMAIN: app.domain,
  }) as { passwords?: number }
}

/** Sets the sync bookkeeping of B's row back, as a copy that failed would have left it. */
async function forgetSyncAtB(bUserId: string, oldHash: string | null): Promise<void> {
  await withClient(async (client) => {
    await client.query('update account_links_memberships set password_synced_at = null where user_id = $1', [bUserId])
    await client.query('update users set password_hash = $2 where id = $1', [bUserId, oldHash])
  })
}

test('TEST-GA06 the own password change reaches every linked club; a staff reset stays; Google signs in at B', async ({
  request,
  playwright,
  baseURL,
}) => {
  const email = testEmailFor('Anna')
  const guardian = await memberWithPassword(request, clubA, email, 'Anna')
  const invitation = await invitationFor(request, clubB, email, 'Anna')
  const aToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  expect((await linkThroughApi(request, clubA, clubB, invitation, aToken)).status).toBe(200)

  // G links Google on A's user (the one-club path of TEST-S01, on the shared app).
  const subject = `google-anna-ga06-${uniqueSuffix()}`
  fake.next({ sub: subject, email: `anna.ga06.${uniqueSuffix()}@gmail.test` })
  const linked = await roundTrip(cleanHttp(playwright.request, String(baseURL)), sessionJar(aToken))
  expect(linked.target).toBe('/club/profile?identity=linked&provider=google')

  // 1. G changes the own password at A: B's user gets the same hash at once, and the new password opens B.
  const firstHash = await passwordHashOf(guardian.userId)
  const newPassword = `Vereino-${uniqueSuffix()}-Cc3!`
  const changed = await at(request, 'PUT', `${clubA.origin}/api/auth/profile`, {
    token: aToken,
    data: { currentPassword: guardian.password, password: newPassword },
  })
  expect(changed.status, JSON.stringify(changed.body)).toBe(200)
  const changedHash = await passwordHashOf(guardian.userId)
  expect(changedHash).not.toBe(firstHash)
  expect(await passwordHashOf(invitation.userId)).toBe(changedHash)
  expect((await tokenIn(request, email, newPassword, clubB.tenantId)).status).toBe(200)
  expect((await tokenIn(request, email, guardian.password, clubB.tenantId)).status).not.toBe(200)
  let token = (await tokenIn(request, email, newPassword, clubA.tenantId)).token
  const synced = await otherClubState(request, token)
  expect(synced.passwordSynced).toBe(true)
  expect(synced.passwordSyncedAt).toBeTruthy()

  // 2. A copy that failed (B's bookkeeping set back, B on the old hash): the club job's retry copies it.
  await forgetSyncAtB(invitation.userId, firstHash)
  expect((await otherClubState(request, token)).passwordSynced).toBe(false)
  expect(cleanupClub(clubB).passwords).toBe(1)
  expect(await passwordHashOf(invitation.userId)).toBe(changedHash)
  expect((await otherClubState(request, token)).passwordSynced).toBe(true)

  // 3. The same pending copy after A's staff reset A's password: the hash no longer has the own change's fingerprint,
  // so the retry copies nothing (DD-GA06).
  await forgetSyncAtB(invitation.userId, firstHash)
  const staffPassword = `Vereino-${uniqueSuffix()}-Dd4!`
  const staffReset = await call(request, 'PUT', '/api/auth/users', clubA.club.superToken, {
    data: { id: guardian.userId, password: staffPassword },
  })
  expect(staffReset.status).toBe(200)
  expect(cleanupClub(clubB).passwords).toBe(0)
  expect(await passwordHashOf(invitation.userId)).toBe(firstHash)
  expect((await tokenIn(request, email, staffPassword, clubB.tenantId)).status).not.toBe(200)

  // G changes the own password at A again (from the staff one): both clubs share it once more.
  token = (await tokenIn(request, email, staffPassword, clubA.tenantId)).token
  const ownPassword = `Vereino-${uniqueSuffix()}-Ee5!`
  const again = await at(request, 'PUT', `${clubA.origin}/api/auth/profile`, {
    token,
    data: { currentPassword: staffPassword, password: ownPassword },
  })
  expect(again.status, JSON.stringify(again.body)).toBe(200)
  expect(await passwordHashOf(invitation.userId)).toBe(await passwordHashOf(guardian.userId))

  // 4. B's staff reset B's password: it changes B only, A keeps the own one, and A's profile names B as not synced.
  const hashA = await passwordHashOf(guardian.userId)
  const bReset = `Vereino-${uniqueSuffix()}-Ff6!`
  const reset = await call(request, 'PUT', '/api/auth/users', clubB.club.superToken, {
    data: { id: invitation.userId, password: bReset },
  })
  expect(reset.status).toBe(200)
  expect(await passwordHashOf(guardian.userId)).toBe(hashA)
  expect((await tokenIn(request, email, bReset, clubA.tenantId)).status).not.toBe(200)
  expect((await tokenIn(request, email, ownPassword, clubA.tenantId)).status).toBe(200)
  expect((await tokenIn(request, email, bReset, clubB.tenantId)).status).toBe(200)
  token = (await tokenIn(request, email, ownPassword, clubA.tenantId)).token
  expect((await otherClubState(request, token)).passwordSynced).toBe(false)
  expect(cleanupClub(clubB).passwords).toBe(0)
  expect((await tokenIn(request, email, bReset, clubB.tenantId)).status).toBe(200)

  // 5. Google at B's address, with the Google link on A's user: the session set on B's address is B's own user.
  fake.next({ sub: subject })
  const start = await rawGet(
    `${clubB.origin}/api/foundation/identity/google/start?redirect=${encodeURIComponent('/club')}`,
  )
  expect(start.status).toBe(302)
  const stateCookie = start.cookies[STATE_COOKIE]
  const authorize = await rawGet(String(start.location))
  const callback = await rawGet(String(authorize.location))
  expect(callback.status).toBe(303)
  const handoff = new URL(String(callback.location))
  expect(handoff.origin).toBe(clubB.origin)
  const accepted = await rawGet(handoff.toString(), `${STATE_COOKIE}=${stateCookie}`)
  expect(accepted.status).toBe(303)
  expect(accepted.location).toBe(`${clubB.origin}/club`)
  expect(accepted.cookies.auth_token).toBeTruthy()
  const claims = claimsOf(accepted.cookies.auth_token)
  expect(claims.sub).toBe(invitation.userId)
  expect(claims.tenantId).toBe(clubB.tenantId)
  // A's identity link is A's row: the sign-in at B leaves it untouched.
  const lastSignedIn = await withClient(async (client) => {
    const result = await client.query<{ last_signed_in_at: Date | null }>(
      'select last_signed_in_at from vereino_identity_links where subject = $1',
      [subject],
    )
    return result.rows[0]?.last_signed_in_at ?? null
  })
  expect(lastSignedIn).toBeNull()
})
