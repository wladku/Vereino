import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { undoByToken } from '@open-mercato/core/helpers/integration/undoHarness'
import {
  addDays,
  createActivity,
  createEvent,
  getActivity,
  getOccurrence,
  listOccurrences,
  moveOccurrence,
  readNotifications,
  updateActivity,
  weekdayOf,
  zoneInstant,
} from '../_fixtures/activities'
import { prepareForAccessibilityScan, scanInColorSchemes, expectNoPageOverflow } from '../_fixtures/axe'
import { getAuthToken } from '../_fixtures/auth'
import { familyFor, readCalendarItem } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { awaitEmails } from '../_fixtures/communication'
import { editRoleFeatures } from '../_fixtures/data-export'
import { getMe, putMe, updateClubSettings } from '../_fixtures/members'
import { actionLogEntries } from '../_fixtures/people'
import { uiTextIn } from '../_fixtures/ui-text'

// ISSUE-1003 (D-049; groups and activities parity spec DD-A05 as amended, REQ-A08, REQ-A09): a coach of the group moves
// a single training of a series. Over the API the coach reads "Edit" and the series flag on it, moves it to another day
// and time (the session is detached, the other sessions and the series keep their time, the families and the section
// coordinator are told in the app and by e-mail) and undoes the move; a coach of another group gets 403, a change of
// the series itself stays refused (403), a collision 409 and a typed venue 422. On the phone (375 px, en and pl) the
// coach opens a series training, taps "Edit", finds club places only and the series note, and moves it.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const NAME = 'Trening Żaków'
const LOCALES = ['en', 'pl'] as const

/** The member pages follow the person's own language (DD-34): set it, then the phone at 375 px in light. */
async function phone(page: Page, request: APIRequestContext, token: string, locale: 'en' | 'pl'): Promise<void> {
  const me = await getMe(request, token)
  const changed = await putMe(request, token, { preferredLocale: locale }, me.body?.person.updatedAt)
  expect(changed.status, JSON.stringify(changed.body)).toBe(200)
  await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 375, height: 812 })
}

test('ISSUE-1003 a coach of the group moves a single training of a series and undoes it; the series, other coaches, collisions and venues stay refused', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1003')
  try {
    const admin = club.adminToken
    const family = await familyFor(request, club)
    const settings = await updateClubSettings(request, admin, { defaultLocale: 'pl' })
    expect(settings.status, JSON.stringify(settings.body)).toBe(200)
    // The platform's own-action log and undo ask for `audit_logs.view_self` and `audit_logs.undo_self`, which the coach
    // role does not hold by default: granted here so the command's own replay check (a coach of the group, D-049) is
    // what decides.
    await editRoleFeatures(request, club, 'vereino_coach', (features) => [
      ...features,
      'audit_logs.view_self',
      'audit_logs.undo_self',
    ])
    const today = calendarDate()
    const first = addDays(today, 2)
    const { id: seriesId } = await createActivity(request, admin, {
      groupId: family.zaki,
      name: NAME,
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(first)};UNTIL=${addDays(today, 36).replaceAll('-', '')}`,
      startsOn: first,
      startTime: '17:00',
      endTime: '18:30',
    })
    const sessions = (await listOccurrences(request, admin, `&activityId=${seriesId}`)).items
    expect(sessions.length).toBeGreaterThanOrEqual(4)
    const [session, second, third, fourth] = sessions
    const coachToken = family.coach.token

    // --- The coach's read offers "Edit" and marks the series session; a coach of another group reads nothing ---
    const read = await readCalendarItem(request, coachToken, session.id, 'as=coach')
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    expect(read.body).toMatchObject({ mayEdit: true, seriesSession: true })
    const otherRead = await readCalendarItem(request, family.instructor.token, session.id, 'as=coach')
    expect(otherRead.status, JSON.stringify(otherRead.body)).toBe(403)

    // --- A coach of another group may not move it ---
    const newDate = addDays(String(session.occurrenceDate), 1)
    const target = { startAt: zoneInstant(newDate, '16:00'), endAt: zoneInstant(newDate, '17:30') }
    const outsider = await moveOccurrence(request, family.instructor.token, session.id, target, session.updatedAt)
    expect(outsider.status, JSON.stringify(outsider.body)).toBe(403)

    // --- The series itself stays with the coordinator ---
    const activity = await getActivity(request, admin, seriesId)
    const seriesChange = await updateActivity(
      request,
      coachToken,
      { id: seriesId, startTime: '16:00', endTime: '17:30' },
      activity.body?.updatedAt,
    )
    expect(seriesChange.status, JSON.stringify(seriesChange.body)).toBe(403)

    // --- A typed venue on a series session: 422 ---
    const venue = await moveOccurrence(
      request,
      coachToken,
      session.id,
      { ...target, venue: { name: 'Hala miejska', address: 'ul. Sportowa 2' } },
      session.updatedAt,
    )
    expect(venue.status, JSON.stringify(venue.body)).toBe(422)
    expect(venue.body?.code).toBe('venue_requires_one_off')

    // --- A collision: the coach also runs a pool session at that time — 409 with the list ---
    const busy = await createEvent(request, admin, {
      groupId: family.poolGroup,
      type: 'other',
      name: 'Zastępstwo na basenie',
      placeId: family.poolPlace,
      coachPersonId: family.coach.personId,
      startsAt: zoneInstant(newDate, '16:30'),
      endsAt: zoneInstant(newDate, '17:00'),
    })
    expect(busy.status, JSON.stringify(busy.body)).toBe(201)
    const collision = await moveOccurrence(request, coachToken, session.id, target, session.updatedAt)
    expect(collision.status, JSON.stringify(collision.body)).toBe(409)
    expect(collision.body?.code).toBe('occurrence_coach_conflict')

    // --- The coach moves the one training to a free time on the next day ---
    const free = { startAt: zoneInstant(newDate, '18:00'), endAt: zoneInstant(newDate, '19:30') }
    const moved = await moveOccurrence(request, coachToken, session.id, free, session.updatedAt)
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    expect(moved.body?.actingRole).toBe('coach')
    expect((moved.body as { notified?: number }).notified).toBeGreaterThan(0)
    const stored = await getOccurrence(request, admin, session.id)
    expect(stored.body).toMatchObject({ ...free, isDetached: true, placeId: family.pitch })
    // The other sessions and the series keep their time.
    expect((await getOccurrence(request, admin, second.id)).body).toMatchObject({
      startAt: second.startAt,
      endAt: second.endAt,
    })
    expect((await getActivity(request, admin, seriesId)).body).toMatchObject({ startTime: '17:00', endTime: '18:30' })

    // The families and the section coordinator are told in the app and by e-mail; the coach who moved it is not.
    const notices = (token: string) =>
      readNotifications(request, token, `&type=activities.occurrence_moved&sourceEntityId=${session.id}`)
    for (const token of [family.guardian.token, family.academyCoordinator.token]) {
      await expect.poll(async () => (await notices(token)).length, { timeout: 30_000 }).toBe(1)
    }
    expect(await notices(coachToken)).toEqual([])
    const subject = uiTextIn('pl', 'activities.notifications.occurrenceMoved.title').replace('{activity}', NAME)
    for (const address of [family.guardian.email, family.academyCoordinator.email]) {
      const [mail] = await awaitEmails(address, subject)
      expect(mail.text).toContain('→')
    }

    // --- The coach undoes the move: the training is back at its time ---
    const moveLog = (await actionLogEntries(request, coachToken, session.id)).find(
      (entry) => entry.commandId === 'activities.occurrences.update',
    )
    expect(moveLog?.context?.actingRole).toBe('coach')
    expect(moveLog?.undoToken).toBeTruthy()
    const undone = await undoByToken(request, coachToken, String(moveLog?.undoToken))
    expect(undone.status(), await undone.text()).toBe(200)
    expect((await getOccurrence(request, admin, session.id)).body).toMatchObject({
      startAt: session.startAt,
      endAt: session.endAt,
    })

    // --- On the phone, in each language: "Edit" on a series training, club places only, the move saved ---
    const coachPassword = await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    const browserToken = await getAuthToken(request, family.coach.email, coachPassword)
    await prepareForAccessibilityScan(page)
    page.setDefaultTimeout(30_000)
    const violations: Record<string, unknown> = {}
    for (const [index, locale] of LOCALES.entries()) {
      const training = [third, fourth][index]
      await phone(page, request, browserToken, locale)
      await page.goto(`/club/occurrences/${training.id}?as=coach`)
      await page.getByTestId('club-session-edit').click()
      await expect(page).toHaveURL(new RegExp(`/club/occurrences/${training.id}/edit`))
      await expect(page.getByTestId('club-edit-form')).toBeVisible()
      await expect(page.getByTestId('club-edit-series-note')).toHaveText(
        uiTextIn(locale, 'activities.club.edit.seriesNote'),
      )
      await expect(page.getByTestId('club-edit-venue-mode-venue')).toHaveCount(0)
      await expect(page.getByTestId('club-edit-place')).toBeVisible()
      await expectNoPageOverflow(page)
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `/club/occurrences/[id]/edit series (${locale})`, async () => {
          await expect(page.getByTestId('club-edit-form')).toBeVisible()
        }),
      )
      const day = addDays(String(training.occurrenceDate), 1)
      await page.getByTestId('club-edit-date').fill(day)
      await page.getByTestId('club-edit-start').fill('18:00')
      await page.getByTestId('club-edit-end').fill('19:30')
      const saved = page.waitForResponse(
        (response) =>
          response.url().endsWith(`/api/activities/occurrences/${training.id}`) &&
          response.request().method() === 'PATCH',
      )
      await page.getByTestId('club-edit-submit').click()
      expect((await saved).status()).toBe(200)
      await expect(page).toHaveURL(new RegExp(`/club/occurrences/${training.id}\\?as=coach`))
      expect((await getOccurrence(request, admin, training.id)).body).toMatchObject({
        startAt: zoneInstant(day, '18:00'),
        endAt: zoneInstant(day, '19:30'),
        isDetached: true,
      })
    }
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
