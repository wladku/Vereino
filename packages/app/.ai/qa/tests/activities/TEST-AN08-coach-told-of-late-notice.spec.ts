import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, readNotifications, safeDay } from '../_fixtures/activities'
import { createNotice, readNotice, updateNotice } from '../_fixtures/absence-notices'
import { calendarDate, createClub } from '../_fixtures/club'
import { uiTextIn } from '../_fixtures/ui-text'
import {
  matchOf,
  newDevice,
  payloadsFor,
  pushClubFor,
  setPreferences,
  startPushStub,
  subscribe,
} from '../_fixtures/web-push'

// Absence notices spec TEST-AN08 (REQ-AN09, DD-AN08, DD-AN09, AC-AN08; D-053; #1421): Żaki has a match in three hours
// and one in five days or more, both run by its coach, whose phone takes pushes. The guardian reports Kuba's injury with
// a note over both: the coach gets one in-app notice, for the session in three hours (linking to its attendance list),
// and one push in the `attendance` category naming Kuba's first name and the session's time — never the surname, the
// category or the note. Nothing for the session in five days; changing the notice the same day tells nobody again.
test.describe.configure({ timeout: 360_000 })

const TYPE = 'activities.absence_notice_reported'

test('TEST-AN08 the coach of a session within 24 hours is told once, without surname or category', async ({
  request,
}) => {
  const club = await createClub(request, 'test-an08')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    const soon = await matchOf(request, push, safeDay(undefined, 2), 'Mecz AN08 dziś')
    const later = await matchOf(request, push, safeDay(undefined, 6), 'Mecz AN08 później')
    // The first match moves to three hours from now (set in the database: no route moves a session this close).
    await withClient((client) =>
      client.query(
        `update activities_occurrences
            set start_at = now() + interval '3 hours', end_at = now() + interval '4 hours'
          where tenant_id = $1 and id = $2`,
        [club.tenant.tenantId, soon.occurrence],
      ),
    )
    await setPreferences(request, push.coach.token, { quietEnabled: false })
    const phone = newDevice(stub, 'coach-phone')
    expect((await subscribe(request, push.coach.token, phone)).status).toBe(201)

    const today = calendarDate()
    const notice = await createNotice(request, push.guardian.token, {
      personId: push.child,
      kind: 'range',
      startsOn: today,
      endsOn: addDays(safeDay(undefined, 6), 7),
      category: 'injury',
      note: 'Skręcona kostka',
    })
    expect(notice.status, JSON.stringify(notice.body)).toBe(201)
    expect(notice.body?.coveredSessions).toEqual(expect.arrayContaining([soon.occurrence, later.occurrence]))

    const told = async () => (await readNotifications(request, push.coach.token)).filter((item) => item.type === TYPE)
    await expect.poll(async () => (await told()).length, { timeout: 60_000 }).toBe(1)
    const [item] = await told()
    expect(item.sourceEntityId).toBe(soon.occurrence)
    expect(item.linkHref).toBe(`/club/occurrences/${soon.occurrence}/attendance`)
    for (const secret of ['Kowalsk', 'injury', 'kostka']) expect(JSON.stringify(item)).not.toContain(secret)

    const attendancePushes = () => payloadsFor(stub, phone).filter((payload) => payload.category === 'attendance')
    await expect.poll(() => attendancePushes().length, { timeout: 90_000 }).toBe(1)
    const [payload] = attendancePushes()
    expect(payload.title).toBe(uiTextIn('pl', 'web_push.push.absenceReported.title'))
    expect(payload.body).toContain('Kuba')
    expect(payload.body).toMatch(/\d{2}:\d{2}$/)
    expect(payload.url).toBe(`/club/occurrences/${soon.occurrence}/attendance`)
    const categoryTexts = ['injury', 'illness', 'other'].flatMap((category) =>
      (['pl', 'en'] as const).map((locale) => uiTextIn(locale, `activities.absenceNotices.category.${category}`)),
    )
    for (const text of ['Kowalski', 'kostka', ...categoryTexts]) expect(JSON.stringify(payload)).not.toContain(text)

    // The guardian changes the category the same day: the coach is not told again.
    const current = await readNotice(request, push.guardian.token, String(notice.body?.id))
    const changed = await updateNotice(request, push.guardian.token, String(notice.body?.id), {
      kind: 'range',
      startsOn: today,
      endsOn: current.body?.endsOn,
      category: 'illness',
      updatedAt: current.body?.updatedAt,
    })
    expect(changed.status, JSON.stringify(changed.body)).toBe(200)
    await new Promise((resolve) => setTimeout(resolve, 8_000))
    expect((await told()).length).toBe(1)
    expect(attendancePushes().length).toBe(1)
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
