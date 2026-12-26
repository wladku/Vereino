import { expect, test } from '@playwright/test'
import { setRoleAclFeatures } from '@open-mercato/core/helpers/integration/authFixtures'
import { readNotifications } from '../_fixtures/activities'
import { birthDateTurning, call, createClub, createStaff, signInAs } from '../_fixtures/club'
import { capturedEmails } from '../_fixtures/members'

// #2030 (follow-up of #1977): the platform notice `auth.password_reset.requested`, created by Vereino's club password
// reset (`foundation/services/password-reset.ts`), stays in the app even when the club's administrator stores an
// override that turns e-mail on for its type (`PATCH /api/notifications/types`). The account gets one e-mail only,
// Vereino's reset e-mail, and the in-app notice with the channels `['in_app']`.
test.describe.configure({ timeout: 300_000 })

const TYPE = 'auth.password_reset.requested'
/** How long the platform's notification delivery gets to send an e-mail it should not send. */
const SETTLE_MS = 15_000

test('ISSUE-2030 an e-mail override of the reset notice sends no second e-mail; the notice stays in the app', async ({
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-2030')
  try {
    const staff = await createStaff(request, club, {
      firstName: 'Resetka',
      lastName: 'Nadpisana',
      birthDate: birthDateTurning(35),
    })
    const token = await signInAs(request, club, staff.userId, staff.email)

    // A real club's administrator holds the platform `admin` role, which carries `notifications.*` (as ISSUE-1977).
    await setRoleAclFeatures(request, club.superToken, {
      roleId: club.tenant.roleId,
      features: ['audit_logs.view_self', 'audit_logs.undo_self', 'notifications.*'],
    })
    const override = await call(request, 'PATCH', '/api/notifications/types', club.adminToken, {
      data: { id: TYPE, channels: ['in_app', 'email'] },
    })
    expect(override.status, JSON.stringify(override.body)).toBe(200)

    const before = capturedEmails(staff.email).length
    const reset = await request.post('/api/auth/reset', {
      form: { email: staff.email, tenantId: club.tenant.tenantId },
    })
    expect(reset.status(), await reset.text()).toBe(200)

    // The account gets the in-app notice, targeted at the app only.
    let notices: Awaited<ReturnType<typeof readNotifications>> = []
    await expect
      .poll(
        async () => {
          notices = await readNotifications(request, token, `&type=${TYPE}`)
          return notices.length
        },
        { timeout: 60_000, message: 'the reset notice' },
      )
      .toBe(1)
    expect((notices[0] as { channels?: unknown }).channels).toEqual(['in_app'])

    // Vereino's reset e-mail arrives; after the platform's delivery had its time, it is the only one.
    const mailsAfter = () => capturedEmails(staff.email).slice(before)
    await expect.poll(() => mailsAfter().length, { timeout: 60_000, message: 'the reset e-mail' }).toBeGreaterThan(0)
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
    const mails = mailsAfter()
    expect(mails, JSON.stringify(mails.map(({ subject, links }) => ({ subject, links })))).toHaveLength(1)
    expect(mails[0]?.links.some((link) => link.includes('/reset/'))).toBe(true)
    expect(mails[0]?.links.some((link) => link.includes('/backend'))).toBe(false)
  } finally {
    await club.cleanup()
  }
})
