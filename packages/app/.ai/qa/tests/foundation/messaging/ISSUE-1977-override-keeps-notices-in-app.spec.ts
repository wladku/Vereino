import { expect, test } from '@playwright/test'
import { setRoleAclFeatures } from '@open-mercato/core/helpers/integration/authFixtures'
import {
  addDays,
  createActivity,
  juneThirtiethNextYear,
  listOccurrences,
  moveOccurrence,
  readNotifications,
  scheduleFor,
  zoneInstant,
} from '../../_fixtures/activities'
import {
  birthDateTurning,
  calendarDate,
  call,
  createClub,
  createPerson,
  createStaff,
  signInAs,
} from '../../_fixtures/club'
import { addMembership } from '../../_fixtures/groups'
import { updateClubSettings } from '../../_fixtures/members'
import { capturedTo } from '../../_fixtures/messaging'
import { createGuardianship } from '../../_fixtures/people'

// ISSUE-1977 (messaging primitives spec AC-M04): a Vereino notice created outside `dispatch` (here the moved session's
// `activities.occurrence_moved`, created through `createClubNotificationBatch`) stays in the app even when the club's
// administrator stores an override that turns e-mail on for its type (`PATCH /api/notifications/types`). The guardian
// gets the in-app notice with the channels `['in_app']` and only Vereino's own e-mail (linking to the session thread),
// never the platform's notification e-mail.
test.describe.configure({ timeout: 600_000 })

const TYPE = 'activities.occurrence_moved'
/** How long the platform's notification delivery gets to send an e-mail it should not send. */
const SETTLE_MS = 15_000

test('ISSUE-1977 an e-mail override of a notice type sends no platform e-mail; the notice stays in the app', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1977')
  try {
    const admin = club.adminToken
    const settings = await updateClubSettings(request, admin, { defaultLocale: 'pl' })
    expect(settings.status, JSON.stringify(settings.body)).toBe(200)
    const { pitch, zaki, coordinator } = await scheduleFor(request, club)
    const today = calendarDate()
    const since = addDays(today, -30)

    const child = await createPerson(request, admin, {
      firstName: 'Jaś',
      lastName: 'Mały',
      birthDate: birthDateTurning(8),
    })
    const guardian = await createStaff(request, club, {
      firstName: 'Kasia',
      lastName: 'Mała',
      birthDate: birthDateTurning(38),
    })
    await createGuardianship(request, admin, {
      guardianPersonId: guardian.personId,
      wardPersonId: child,
      validFrom: since,
    })
    await addMembership(request, admin, { groupId: zaki, personId: child, role: 'participant', validFrom: since })
    const { id: activityId } = await createActivity(request, admin, {
      groupId: zaki,
      name: 'Trening Żaków',
      type: 'training',
      placeId: pitch,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=TU;UNTIL=${juneThirtiethNextYear(today).until}`,
      startsOn: addDays(today, 1),
      startTime: '17:00',
      endTime: '18:30',
    })
    const session = (await listOccurrences(request, admin, `&activityId=${activityId}`)).items.at(0)
    if (!session) throw new Error('[internal] the series has no session')
    const guardianToken = await signInAs(request, club, guardian.userId, guardian.email)

    // A real club's administrator holds the platform `admin` role (`CLUB_ADMIN_PLATFORM_ROLE`), which carries the
    // platform's `notifications.*`; the fixture's administrator role gets the same grant (TEST-F01, TEST-027).
    await setRoleAclFeatures(request, club.superToken, {
      roleId: club.tenant.roleId,
      features: ['audit_logs.view_self', 'audit_logs.undo_self', 'notifications.*'],
    })
    // The club's administrator turns e-mail on for the type in their own club.
    const override = await call(request, 'PATCH', '/api/notifications/types', admin, {
      data: { id: TYPE, channels: ['in_app', 'email'] },
    })
    expect(override.status, JSON.stringify(override.body)).toBe(200)

    const mailsBefore = capturedTo([guardian.email]).length
    const newDate = addDays(String(session.occurrenceDate), 1)
    const moved = await moveOccurrence(
      request,
      coordinator,
      session.id,
      { startAt: zoneInstant(newDate, '17:00'), endAt: zoneInstant(newDate, '18:30') },
      session.updatedAt,
    )
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)

    // The guardian gets the in-app notice, targeted at the app only.
    let notices: Awaited<ReturnType<typeof readNotifications>> = []
    await expect
      .poll(
        async () => {
          notices = await readNotifications(request, guardianToken, `&type=${TYPE}&sourceEntityId=${session.id}`)
          return notices.length
        },
        { timeout: 60_000, message: 'the guardian has the moved-session notice' },
      )
      .toBe(1)
    expect((notices[0] as { channels?: unknown }).channels).toEqual(['in_app'])

    // Vereino's own e-mail arrives; after the platform's delivery had its time, it is the only one.
    const mailsAfter = () => capturedTo([guardian.email]).slice(mailsBefore)
    await expect.poll(() => mailsAfter().length, { timeout: 60_000, message: "Vereino's e-mail" }).toBeGreaterThan(0)
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
    const mails = mailsAfter()
    expect(mails).toHaveLength(1)
    // Vereino's e-mail links to the session thread in the club app; the platform's would link to its notification panel.
    expect(mails[0]?.links.some((link) => link.includes('/club/messages/'))).toBe(true)
    expect(mails[0]?.links.some((link) => link.includes('/backend/notifications'))).toBe(false)
  } finally {
    await club.cleanup()
  }
})
