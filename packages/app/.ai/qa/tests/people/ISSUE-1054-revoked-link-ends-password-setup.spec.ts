import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { createClub, getPerson, uniqueSuffix } from '../_fixtures/club'
import { confirmPassword, invitedGuardianOf, linkFor, startLink } from '../_fixtures/invitation-links'

// #1054 (personal invitation link spec REQ-IL05): taking a newer invitation link revokes the earlier one, and the
// password-setup link the guardian already started from the earlier link stops working with it. The newer link starts
// its own setup, which works.
test.describe.configure({ timeout: 300_000 })

/** The raw token of a platform `/reset/{raw}` URL. */
function resetTokenOf(resetUrl: string): string {
  return decodeURIComponent(resetUrl.split('/reset/')[1]?.split(/[?#]/)[0] ?? '')
}

test('ISSUE-1054 a revoked invitation link also ends the password setup started from it', async ({ request }) => {
  const club = await createClub(request, 'issue-1054')
  try {
    const family = await familyFor(request, club)
    const guardian = await invitedGuardianOf(request, club, family.younger.personId, {
      firstName: 'Celina',
      lastName: 'Odwołana',
    })

    // The guardian starts the activation from the first link: a 48-hour setup URL.
    const first = await linkFor(request, club.adminToken, guardian.personId)
    const started = await startLink(request, first)
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    const staleSetup = String(started.body?.url)
    expect(resetTokenOf(staleSetup).length).toBeGreaterThan(10)

    // The administrator takes a newer link: the first one is revoked, and so is the setup URL started from it.
    const second = await linkFor(request, club.adminToken, guardian.personId)
    const revoked = await startLink(request, first)
    expect(revoked.status).toBe(410)
    const stale = await request.post('/api/auth/reset/confirm', {
      form: { token: resetTokenOf(staleSetup), password: `Vereino-${uniqueSuffix()}-Aa1!` },
    })
    expect(stale.status(), await stale.text()).toBe(400)
    const stillInvited = await getPerson(request, club.adminToken, guardian.personId)
    expect((stillInvited.body as { account?: { state?: string } }).account?.state).toBe('invited')

    // The newer link starts its own setup, which sets the password.
    const fresh = await startLink(request, second)
    expect(fresh.status, JSON.stringify(fresh.body)).toBe(200)
    await confirmPassword(request, String(fresh.body?.url))
    const activated = await getPerson(request, club.adminToken, guardian.personId)
    expect((activated.body as { account?: { state?: string } }).account?.state).toBe('active')
  } finally {
    await club.cleanup()
  }
})
