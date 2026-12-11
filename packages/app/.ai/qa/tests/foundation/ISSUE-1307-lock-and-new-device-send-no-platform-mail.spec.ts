import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { postLogin } from '../_fixtures/auth'
import { createClub } from '../_fixtures/club'
import { confirmPassword, invitedGuardianOf, linkFor, startLink } from '../_fixtures/invitation-links'
import { capturedEmails, type CapturedEmail } from '../_fixtures/members'
import { uiText } from '../_fixtures/ui-text'

// #1307 (follow-up of #1267): the platform's security alerts `auth.account.locked` and `auth.login.new_device` stay
// in-app only, like the password and role notices. A guardian whose sign-in is locked after wrong passwords and who
// then signs in from another device gets no English "Open Mercato" notification e-mail and no link into `/backend`.
test.describe.configure({ timeout: 300_000 })

/** Time the notification delivery subscriber gets to send an e-mail it should not send. */
const DELIVERY_GRACE_MS = 10_000

/**
 * Wrong passwords the guardian sends: more than the platform's per-account sign-in limit (`RATE_LIMIT_LOGIN_*`, 5 a
 * minute, then a 60 s block), the only sign-in lock the installed platform has. The integration server may run with
 * the limiter off, so a wrong password answers 401 or, over the limit, 429.
 */
const WRONG_ATTEMPTS = 6
const LOGIN_BLOCK_MS = 65_000

const NEW_DEVICE_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile',
}

const NOTIFICATION_SUBJECTS = [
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

test('ISSUE-1307 a locked sign-in and a new device e-mail no platform notification', async ({ request }) => {
  const club = await createClub(request, 'issue-1307')
  try {
    const family = await familyFor(request, club)
    const guardian = await invitedGuardianOf(request, club, family.younger.personId, {
      firstName: 'Zofia',
      lastName: 'Zablokowana',
    })
    const started = await startLink(request, await linkFor(request, club.adminToken, guardian.personId))
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    const password = await confirmPassword(request, String(started.body?.url))

    // Lock: wrong passwords past the sign-in limit.
    const statuses: number[] = []
    for (let attempt = 0; attempt < WRONG_ATTEMPTS; attempt += 1) {
      statuses.push((await postLogin(request, guardian.email, `${password}-wrong`)).status)
    }
    expect(
      statuses.every((status) => status === 401 || status === 429),
      JSON.stringify(statuses),
    ).toBe(true)

    // New device: the right password from another browser, after the block when the limiter answered 429.
    let signIn = await postLogin(request, guardian.email, password, {}, NEW_DEVICE_HEADERS)
    if (signIn.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, LOGIN_BLOCK_MS))
      signIn = await postLogin(request, guardian.email, password, {}, NEW_DEVICE_HEADERS)
    }
    expect(signIn.status, JSON.stringify(signIn.body)).toBe(200)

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
