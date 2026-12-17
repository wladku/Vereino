import { expect, test } from '@playwright/test'
import { cancelOccurrence, readNotifications } from '../_fixtures/activities'
import { firstSession, weeklySeries } from '../_fixtures/attendance'
import { createClub } from '../_fixtures/club'
import { awaitEmails } from '../_fixtures/communication'
import { updateClubSettings } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'
import { mixedClub } from '../_fixtures/vocabulary'

// TEST-SV06 (section vocabulary spec REQ-SV08, J-SV02, AC-SV06, phase 3; #1683): the instructor of the swimming group
// cancels a session. The guardian of the swimming child gets the in-app notice stored with the variant key
// `…occurrenceCancelled.bodyByCoach__instruction` (DD-SV06; web push reads its words from that key), and the
// cancellation e-mail, read from the test mailbox, names the canceller "(instruktor)" in the guardian's language, never
// "(trener)". The guardian's session view in the swimming words is TEST-SV09; a football cancellation keeping the base
// key is TEST-SV05.
test.describe.configure({ timeout: 300_000 })

const SESSION_NOTICE = 'activities.occurrence_cancelled'

test('TEST-SV06 a swimming cancellation reaches the guardian in the instruction words, in the app and by e-mail', async ({
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sv06')
  try {
    const family = await mixedClub(request, club)
    expect((await updateClubSettings(request, club.adminToken, { defaultLocale: 'pl' })).status).toBe(200)
    const activityName = `Basen — odwołanie ${String(Date.now()).slice(-6)}`
    const session = firstSession(
      (
        await weeklySeries(request, club, family.poolCoordinator.token, {
          groupId: family.poolGroup,
          placeId: family.poolPlace,
          name: activityName,
          type: 'training',
          weekday: 'TH',
          start: '18:00',
          end: '19:00',
        })
      ).sessions,
    )

    const cancelled = await cancelOccurrence(
      request,
      family.instructor.token,
      session.id,
      'Basen zamknięty',
      session.updatedAt,
    )
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)

    // In the app: the stored notice carries the instruction variant of the body that names the canceller.
    const query = `&type=${SESSION_NOTICE}&sourceEntityId=${session.id}`
    await expect
      .poll(async () => (await readNotifications(request, family.guardian.token, query)).length, {
        timeout: 30_000,
        message: 'the guardian has the cancellation notice',
      })
      .toBe(1)
    const [notice] = await readNotifications(request, family.guardian.token, query)
    expect((notice as { bodyKey?: string | null }).bodyKey).toBe(
      'activities.notifications.occurrenceCancelled.bodyByCoach__instruction',
    )

    // By e-mail, in Polish (the guardian's language is the club's): "Odwołany przez: Irena Instruktor (instruktor)."
    const [mail] = await awaitEmails(family.guardian.email, `Odwołane: ${activityName}`)
    const instructor = uiTextIn('pl', 'communication.roles.coach__instruction')
    const coach = uiTextIn('pl', 'communication.roles.coach')
    expect(mail.text).toContain(`Irena Instruktor (${instructor})`)
    expect(mail.text).not.toContain(`(${coach})`)
  } finally {
    await club.cleanup()
  }
})
