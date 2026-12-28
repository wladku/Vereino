import { expect, test, type APIRequestContext } from '@playwright/test'
import { signInWithPassword } from '../_fixtures/auth'
import {
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  call,
  createAccount,
  createClub,
  createPerson,
  getPerson,
  uniqueSuffix,
  type Club,
} from '../_fixtures/club'
import { confirmPassword, startLink } from '../_fixtures/invitation-links'
import { capturedTo, uniqueAddress } from '../_fixtures/messaging'

// TEST-EC01: a new login e-mail ends every unused password-setup and password-reset link of that account in the same
// transaction — for an invited and for an active account, whether an administrator changes it on the person record
// (`people.persons.update_account`) or the member changes it on the profile (`PUT /api/foundation/profile/email`).
// A link sent to the new address afterwards works, and the links of other accounts keep working.
test.describe.configure({ timeout: 300_000 })

/** The raw token of a `/reset/{raw}` URL. */
function resetTokenOf(resetUrl: string): string {
  return decodeURIComponent(resetUrl.split('/reset/')[1]?.split(/[?#]/)[0] ?? '')
}

/** The newest `/reset/` link e-mailed to `email`, after waiting for the `count`-th e-mail with one. */
async function resetLinkTo(email: string, count: number): Promise<string> {
  const links = () =>
    capturedTo([email]).flatMap((mail) => mail.links.filter((href) => href.includes('/reset/')).slice(0, 1))
  await expect.poll(() => links().length, { timeout: 20_000, message: `reset link to ${email}` }).toBe(count)
  return links()[count - 1]
}

/** The newest personal invitation link (`/club/i/{token}`) e-mailed to `email`. */
async function invitationLinkTo(email: string): Promise<string> {
  const links = () =>
    capturedTo([email]).flatMap((mail) => mail.links.filter((href) => /\/club\/i\/[A-Za-z0-9_-]{20,}$/.test(href)))
  await expect
    .poll(() => links().length, { timeout: 20_000, message: `invitation link to ${email}` })
    .toBeGreaterThan(0)
  return links().at(-1) as string
}

/** `POST /api/auth/reset/confirm` with a fresh password; returns the status. */
async function confirmStatus(request: APIRequestContext, resetUrl: string): Promise<number> {
  const token = resetTokenOf(resetUrl)
  expect(token.length).toBeGreaterThan(10)
  const response = await request.post('/api/auth/reset/confirm', {
    form: { token, password: `Vereino-${uniqueSuffix()}-Aa1!` },
  })
  return response.status()
}

/**
 * A person with an invited account at a fresh address, and its password-setup link: the account e-mail carries the
 * personal invitation link (#2049), which the guardian's page starts.
 */
async function invitedAccount(request: APIRequestContext, club: Club, label: string) {
  const personId = await createPerson(request, club.adminToken, {
    firstName: 'Ewa',
    lastName: `Adresowa ${label}`,
    birthDate: birthDateTurning(40),
  })
  const email = uniqueAddress(`test-ec01-${label}`)
  const created = await createAccount(request, club.adminToken, personId, email)
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  const userId = String(created.body?.userId)
  club.extraUserIds.push(userId)
  const started = await startLink(request, await invitationLinkTo(email))
  expect(started.status, JSON.stringify(started.body)).toBe(200)
  return { personId, userId, email, setupLink: String(started.body?.url) }
}

/** The administrator's login e-mail change on the person record. */
async function changeLoginEmail(request: APIRequestContext, club: Club, personId: string, email: string) {
  const current = await getPerson(request, club.adminToken, personId)
  expect(current.status, JSON.stringify(current.body)).toBe(200)
  const changed = await call<{ account?: { state?: string; email?: string } }>(
    request,
    'PUT',
    `/api/people/persons/${personId}/account`,
    club.adminToken,
    {
      data: { email },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String((current.body as { updatedAt?: string }).updatedAt) },
    },
  )
  expect(changed.status, JSON.stringify(changed.body)).toBe(200)
  expect(changed.body?.account?.email).toBe(email)
  return changed.body?.account?.state
}

/** "Forgot password" for `email`; returns the reset link e-mailed for it (the `count`-th one to that address). */
async function requestReset(request: APIRequestContext, email: string, count: number): Promise<string> {
  const response = await request.post('/api/auth/reset', { form: { email } })
  expect(response.status(), await response.text()).toBe(200)
  return resetLinkTo(email, count)
}

test('TEST-EC01 a new login e-mail ends the unused password links of that account only', async ({ request }) => {
  const club = await createClub(request, 'test-ec01')
  try {
    // An invited account whose login e-mail the administrator changes: its setup link ends; the invitation to the new
    // address sets the password. Another invited account's setup link is untouched.
    const invited = await invitedAccount(request, club, 'invited')
    const bystander = await invitedAccount(request, club, 'bystander')
    const invitedNewEmail = uniqueAddress('test-ec01-invited-new')
    expect(await changeLoginEmail(request, club, invited.personId, invitedNewEmail)).toBe('invited')
    expect(await confirmStatus(request, invited.setupLink)).toBe(400)
    const started = await startLink(request, await invitationLinkTo(invitedNewEmail))
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    await confirmPassword(request, String(started.body?.url))
    expect(
      ((await getPerson(request, club.adminToken, invited.personId)).body as { account?: { state?: string } }).account
        ?.state,
    ).toBe('active')

    // An active account whose login e-mail the administrator changes: the reset link sent to the old address ends; a
    // reset requested for the new address works. The other account's reset link still works.
    const active = await invitedAccount(request, club, 'active')
    await confirmPassword(request, active.setupLink)
    await confirmPassword(request, bystander.setupLink)
    const staleReset = await requestReset(request, active.email, 1)
    const bystanderReset = await requestReset(request, bystander.email, 1)
    const activeNewEmail = uniqueAddress('test-ec01-active-new')
    expect(await changeLoginEmail(request, club, active.personId, activeNewEmail)).toBe('active')
    expect(await confirmStatus(request, staleReset)).toBe(400)
    expect(await confirmStatus(request, await requestReset(request, activeNewEmail, 1))).toBe(200)
    expect(await confirmStatus(request, bystanderReset)).toBe(200)

    // The member's own login e-mail change on the profile ends the member's unused reset link the same way.
    const own = await invitedAccount(request, club, 'own')
    const ownPassword = await confirmPassword(request, own.setupLink)
    const ownToken = await signInWithPassword(request, own.email, ownPassword)
    const ownReset = await requestReset(request, own.email, 1)
    const ownNewEmail = uniqueAddress('test-ec01-own-new')
    const changedOwn = await call<{ ok?: boolean; email?: string }>(
      request,
      'PUT',
      '/api/foundation/profile/email',
      ownToken,
      { data: { email: ownNewEmail, currentPassword: ownPassword } },
    )
    expect(changedOwn.status, JSON.stringify(changedOwn.body)).toBe(200)
    expect(changedOwn.body).toEqual({ ok: true, email: ownNewEmail })
    expect(await confirmStatus(request, ownReset)).toBe(400)
    expect(await confirmStatus(request, await requestReset(request, ownNewEmail, 1))).toBe(200)
  } finally {
    await club.cleanup()
  }
})
