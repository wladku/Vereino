import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import {
  at,
  clubAtAddress,
  codeOf,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  membershipsOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { capturedCount, completeSecondFactor } from '../_fixtures/auth'
import { assignRole, calendarDate, testEmailFor } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'

// TEST-GA04 (guardian account spec BR-GA7, DD-GA07, REQ-GA07, AC-GA07; #1139): the linked guardian G is a treasurer in
// club B (a second-factor, staff role) and only a guardian in club A. Signing in at A asks for the second factor and
// A's session gets the staff idle timeout; a switch to B asks for the second factor at the redeem; when A then grants G
// a second-factor role, G's sessions in B end.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'ga04a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'ga04b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

/** The live sessions of a user. */
async function sessionsOf(userId: string): Promise<{ count: number }> {
  return withClient(async (client) => {
    const result = await client.query('select id from sessions where user_id = $1 and deleted_at is null', [userId])
    return { count: result.rows.length }
  })
}

test('TEST-GA04 a second-factor role in any linked club applies at sign-in, at every switch and to sessions', async ({
  request,
}) => {
  const email = testEmailFor('Anna')
  const guardian = await memberWithPassword(request, clubA, email, 'Anna')
  const invitation = await invitationFor(request, clubB, email, 'Anna')
  const plain = await tokenIn(request, email, guardian.password, clubA.tenantId)
  expect(plain.challenge).toBe(false)
  expect((await linkThroughApi(request, clubA, clubB, invitation, plain.token)).status).toBe(200)
  const rows = await membershipsOf([guardian.userId, invitation.userId])
  const rowB = rows.find((row) => row.user_id === invitation.userId)

  // G becomes the treasurer of B.
  await assignRole(request, clubB.club.adminToken, {
    personId: invitation.personId,
    role: 'treasurer',
    validFrom: calendarDate(0),
  })

  // Signing in at A as a guardian now asks for the second factor, and A's session is a staff session.
  const since = capturedCount(email)
  const challenged = await tokenIn(request, email, guardian.password, clubA.tenantId)
  expect(challenged.challenge).toBe(true)
  const aToken = await completeSecondFactor(request, email, challenged.token, since)
  // A's session is a staff session: the activity route narrows it to the staff idle timeout.
  const activity = await request.post('/api/foundation/session/activity', {
    headers: { Authorization: `Bearer ${aToken}` },
  })
  expect(activity.status()).toBe(200)
  const staff = (await activity.json()) as { staff: boolean; idleTimeoutSeconds: number | null }
  expect(staff.staff).toBe(true)
  expect(staff.idleTimeoutSeconds).toBeGreaterThan(0)

  // A switch to B asks for the second factor at the redeem: no session cookie yet.
  const issued = await at<{ targetAddress: string }>(request, 'POST', `${clubA.origin}/api/account_links/handoffs`, {
    token: aToken,
    data: { targetMembershipId: rowB?.id },
  })
  expect(issued.status, JSON.stringify(issued.body)).toBe(201)
  const redeemed = await at<{ secondFactor?: unknown; redirect?: string }>(
    request,
    'POST',
    `${clubB.origin}/api/account_links/handoffs/redeem`,
    { data: { code: codeOf(String(issued.body?.targetAddress)) } },
  )
  expect(redeemed.status, JSON.stringify(redeemed.body)).toBe(200)
  expect(redeemed.body?.secondFactor).toBeTruthy()
  expect(redeemed.body?.redirect).toBe('/login/second-factor?step=club')

  // G holds a full session at B; when A grants G a second-factor role, G's B sessions end.
  const bSince = capturedCount(email)
  const bChallenge = await tokenIn(request, email, guardian.password, clubB.tenantId)
  expect(bChallenge.challenge).toBe(true)
  const bToken = await completeSecondFactor(request, email, bChallenge.token, bSince)
  expect((await sessionsOf(invitation.userId)).count).toBeGreaterThan(0)
  // B's session is a staff session too (REQ-GA07, "on both sessions"; #1366).
  const bActivity = await request.post('/api/foundation/session/activity', {
    headers: { Authorization: `Bearer ${bToken}` },
  })
  expect(bActivity.status()).toBe(200)
  const bStaff = (await bActivity.json()) as { staff: boolean; idleTimeoutSeconds: number | null }
  expect(bStaff.staff).toBe(true)
  expect(bStaff.idleTimeoutSeconds).toBeGreaterThan(0)
  await assignRole(request, clubA.club.adminToken, {
    personId: guardian.personId,
    role: 'treasurer',
    validFrom: calendarDate(0),
  })
  await expect.poll(async () => (await sessionsOf(invitation.userId)).count, { timeout: 30_000 }).toBe(0)
})
