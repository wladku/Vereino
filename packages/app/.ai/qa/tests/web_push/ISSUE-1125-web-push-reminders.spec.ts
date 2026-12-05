import { expect, test, type APIRequestContext } from '@playwright/test'
import { addDays, createActivity } from '../_fixtures/activities'
import { familyFor, sessionsOf } from '../_fixtures/attendance'
import { calendarDate, call, createClub, type Club } from '../_fixtures/club'
import { guardianMedicalConsent, putMedical, runMedicalReminders, wardOf } from '../_fixtures/medical'
import { certifyClub, mondayOf, runSzspPlanningReminders } from '../_fixtures/szsp'
import { uiTextIn } from '../_fixtures/ui-text'
import { deliveriesOf, newDevice, payloadsFor, setPreferences, startPushStub, subscribe } from '../_fixtures/web-push'

// Web push spec phase 3 (#1125). TEST-WP07, reminders (REQ-WP05, REQ-WP07, WP-AC-05, WP-AC-07): the medical certificate
// reminder (`people:medical-reminders`) reaches the guardian's device and the SZSP planning digest
// (`activities:szsp-planning-reminders`) the coach's, once each, in the category "Reminders" with its fixed text — the
// medical one names neither the child nor the exam; the category is offered in the profile; with "Reminders" off the
// next medical reminder (expired) is written as `skipped_category` and never sent. The pilot reminder is TEST-WP08
// (`ISSUE-1125-web-push-panel.spec.ts`), where the club administrator turns push on in the panel.
test.describe.configure({ timeout: 600_000 })

async function sessionOn(
  request: APIRequestContext,
  club: Club,
  token: string,
  data: { groupId: string; placeId: string; coachPersonId: string; startsOn: string; name: string },
): Promise<string> {
  const activity = await createActivity(request, token, {
    ...data,
    type: 'training',
    startTime: '17:00',
    endTime: '18:00',
  })
  const session = (await sessionsOf(request, club, activity.id)).at(0)
  if (!session) throw new Error(`[test] activity ${activity.id} has no session`)
  return session.id
}

test('ISSUE-1125-web-push-07 medical and SZSP reminders are pushed with their generic texts', async ({ request }) => {
  const club = await createClub(request, 'issue-1125-web-push-07')
  const stub = await startPushStub()
  try {
    const family = await familyFor(request, club)
    const ward = family.younger
    const personal = new RegExp([ward.firstName, ward.lastName, 'orzeczenie', 'lekarsk', 'SZSP'].join('|'), 'i')

    // The guardian's phone and the coach's phone, quiet hours off so nothing waits.
    const config = await call<{ categories?: string[] }>(request, 'GET', '/api/web_push/config', family.guardian.token)
    expect(config.status, JSON.stringify(config.body)).toBe(200)
    expect(config.body?.categories).toContain('reminders')
    await setPreferences(request, family.guardian.token, { quietEnabled: false })
    await setPreferences(request, family.coach.token, { quietEnabled: false })
    const guardianPhone = newDevice(stub, 'guardian')
    const guardianPhoneId = (await subscribe(request, family.guardian.token, guardianPhone)).id
    const coachPhone = newDevice(stub, 'coach')
    await subscribe(request, family.coach.token, coachPhone)
    const reminders = (device: typeof guardianPhone) =>
      payloadsFor(stub, device).filter((payload) => payload.category === 'reminders')

    // The ward's medical certificate ends in 30 days: the guardian's reminder, as a push without the child or the exam.
    await guardianMedicalConsent(request, family.guardian.token, ward.personId, true)
    const monthAhead = await putMedical(
      request,
      family.guardian.token,
      ward.personId,
      calendarDate(30),
      (await wardOf(request, family.guardian.token, ward.personId)).medical?.updatedAt ?? null,
    )
    expect(monthAhead.status, JSON.stringify(monthAhead.body)).toBe(200)
    expect(runMedicalReminders(club, calendarDate()).counts).toMatchObject({ reminded: 1, failed: 0 })
    await expect.poll(() => reminders(guardianPhone).length, { timeout: 90_000 }).toBe(1)
    expect(reminders(guardianPhone)[0]).toMatchObject({
      title: uiTextIn('pl', 'web_push.push.medicalReminder.title'),
      body: uiTextIn('pl', 'web_push.push.medicalReminder.body'),
      url: '/club/profile',
      urgent: false,
    })

    // A green club's school team with unplanned sessions in two weeks: on that week's Saturday the coach's digest.
    await certifyClub(request, club, 'green', [family.academy])
    const week = addDays(mondayOf(calendarDate()), 14)
    await sessionOn(request, club, club.adminToken, {
      groupId: family.zaki,
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      startsOn: addDays(week, 1),
      name: 'Trening WP07',
    })
    expect(runSzspPlanningReminders(club, addDays(week, -2)).counts).toMatchObject({ reminded: 2, failed: 0 })
    await expect.poll(() => reminders(coachPhone).length, { timeout: 90_000 }).toBe(1)
    expect(reminders(coachPhone)[0]).toMatchObject({
      title: uiTextIn('pl', 'web_push.push.reminder.title'),
      body: uiTextIn('pl', 'web_push.push.reminder.body'),
      url: expect.stringMatching(/^\/club\/reports\/pzpn(\?|$)/),
      urgent: false,
    })
    expect(JSON.stringify([...reminders(guardianPhone), ...reminders(coachPhone)])).not.toMatch(personal)

    // "Reminders" off: the certificate's last day (expired notice) is written as skipped and never sent.
    await setPreferences(request, family.guardian.token, { categories: { reminders: false } })
    const today = await putMedical(
      request,
      family.guardian.token,
      ward.personId,
      calendarDate(),
      (await wardOf(request, family.guardian.token, ward.personId)).medical?.updatedAt ?? null,
    )
    expect(today.status, JSON.stringify(today.body)).toBe(200)
    expect(runMedicalReminders(club, calendarDate()).counts).toMatchObject({ reminded: 1, failed: 0 })
    await expect
      .poll(async () => (await deliveriesOf(guardianPhoneId)).map((row) => `${row.category}:${row.status}`), {
        timeout: 90_000,
      })
      .toContain('reminders:skipped_category')
    expect(reminders(guardianPhone)).toHaveLength(1)
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
