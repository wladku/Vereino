import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { createClub } from '../_fixtures/club'
import { confirmPassword, invitedGuardianOf, linkFor, startLink } from '../_fixtures/invitation-links'
import { capturedEmails, type CapturedEmail } from '../_fixtures/members'
import { uiText } from '../_fixtures/ui-text'

// #1267 (owner decision option 2, 2026-12-07): the platform's password notifications
// (`auth.password_reset.requested`, `auth.password_reset.completed`) and role notices (`auth.role.assigned`) stay
// in-app only. A guardian who is invited, activates the account and resets the password gets the invitation and reset
// e-mails and nothing else: no English "Open Mercato" notification e-mail and no link into `/backend`.
test.describe.configure({ timeout: 300_000 })

/** Time the notification delivery subscriber gets to send an e-mail it should not send. */
const DELIVERY_GRACE_MS = 10_000

const RESET_SUBJECT = uiText('auth.email.resetPassword.subject')

const NOTIFICATION_SUBJECTS = [
  uiText('auth.notifications.passwordReset.requested.title'),
  uiText('auth.notifications.passwordReset.completed.title'),
  uiText('auth.notifications.role.assigned.title'),
  uiText('auth.notifications.account.locked.title'),
  uiText('auth.notifications.login.newDevice.title'),
]

function platformNotificationMails(mails: CapturedEmail[]): CapturedEmail[] {
  return mails.filter(
    (mail) =>
      NOTIFICATION_SUBJECTS.some((subject) => subject.test(mail.subject)) ||
      mail.links.some((href) => href.includes('/backend')),
  )
}

test('ISSUE-1267 a password reset e-mails the reset link only, no platform notification', async ({ request }) => {
  const club = await createClub(request, 'issue-1267')
  try {
    const family = await familyFor(request, club)
    const guardian = await invitedGuardianOf(request, club, family.younger.personId, {
      firstName: 'Halina',
      lastName: 'Resetowa',
    })

    // Activation: the guardian sets the first password (the platform's reset confirmation).
    const started = await startLink(request, await linkFor(request, club.adminToken, guardian.personId))
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    await confirmPassword(request, String(started.body?.url))

    // Reset: "forgot password" sends the reset e-mail, whose link sets a new password.
    const before = capturedEmails(guardian.email).length
    const reset = await request.post('/api/auth/reset', { form: { email: guardian.email } })
    expect(reset.status(), await reset.text()).toBe(200)
    const resetMails = () =>
      capturedEmails(guardian.email)
        .slice(before)
        .filter((mail) => RESET_SUBJECT.test(mail.subject))
    await expect.poll(() => resetMails().length, { timeout: 20_000, message: 'reset e-mail' }).toBe(1)
    const resetMail = resetMails()[0]
    const resetLink = resetMail.links.find((href) => href.includes('/reset/'))
    expect(resetLink, JSON.stringify(resetMail)).toBeTruthy()
    await confirmPassword(request, String(resetLink))

    await new Promise((resolve) => setTimeout(resolve, DELIVERY_GRACE_MS))
    const mails = capturedEmails(guardian.email)
    expect(
      platformNotificationMails(mails),
      JSON.stringify(mails.map(({ subject, links }) => ({ subject, links }))),
    ).toEqual([])
  } finally {
    await club.cleanup()
  }
})
