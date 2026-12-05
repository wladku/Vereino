import { expect, test } from '@playwright/test'
import {
  clubAtAddress,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  passwordHashOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { OPTIMISTIC_LOCK_HEADER, call, getPerson, testEmailFor, uniqueSuffix } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'

// TEST-GA03 (guardian account spec DD-GA06, REQ-GA06, AC-GA06; #1139): club A's administrator resets the linked
// guardian's A password and changes its login e-mail. Neither opens the guardian's account at B: B refuses the new A
// password, B's password hash is unchanged and B still accepts the person's own password.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'ga03a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'ga03b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

test('TEST-GA03 a staff-started reset or e-mail change in club A never opens club B', async ({ request }) => {
  const email = testEmailFor('Anna')
  const guardian = await memberWithPassword(request, clubA, email, 'Anna')
  const invitation = await invitationFor(request, clubB, email, 'Anna')
  const aToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  expect((await linkThroughApi(request, clubA, clubB, invitation, aToken)).status).toBe(200)
  const hashB = await passwordHashOf(invitation.userId)

  // A's staff set a new password on A's account.
  const newPassword = `Vereino-${uniqueSuffix()}-Bb2!`
  const reset = await call(request, 'PUT', '/api/auth/users', clubA.club.superToken, {
    data: { id: guardian.userId, password: newPassword },
  })
  expect(reset.status).toBe(200)
  // A's administrator changes the A account's login e-mail.
  const person = await getPerson(request, clubA.club.adminToken, guardian.personId)
  const changed = await call(
    request,
    'PUT',
    `/api/people/persons/${guardian.personId}/account`,
    clubA.club.adminToken,
    {
      data: { email: testEmailFor('Zmiana') },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String((person.body as { updatedAt?: string } | null)?.updatedAt) },
    },
  )
  expect(changed.status, JSON.stringify(changed.body)).toBe(200)

  // B refuses the new A password; B's hash is unchanged; the person's own password still opens B.
  expect((await tokenIn(request, email, newPassword, clubB.tenantId)).status).not.toBe(200)
  expect(await passwordHashOf(invitation.userId)).toBe(hashB)
  expect((await tokenIn(request, email, guardian.password, clubB.tenantId)).status).toBe(200)
})
