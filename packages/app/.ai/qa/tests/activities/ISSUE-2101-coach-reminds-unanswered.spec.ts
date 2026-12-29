import { expect, test } from '@playwright/test'
import { addDays, cancelOccurrence, createActivity, getOccurrence } from '../_fixtures/activities'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { declare, familyFor, readAttendanceList, sessionsOf } from '../_fixtures/attendance'
import { call, calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { awaitEmails, emailsTo } from '../_fixtures/communication'
import { linkApi, publicCall, startSession, tokenFromEmail } from '../_fixtures/declaration-links'
import { updateClubSettings } from '../_fixtures/members'
import { uiText } from '../_fixtures/ui-text'

// #2101 (gap analysis round 4, P48): "Remind who has not answered" on the coach's attendance list of one `confirm`
// session e-mails the existing personal declaration link to the families of the participants without an answer — at
// most once per session, also under two parallel requests, after which the list says when it was sent. A family that
// answered gets nothing. A coach of another group gets 403, and a training (`absence_only`), a cancelled and a started
// session answer 409. The browser part sends the reminder of a second match from the page.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type RemindBody = { sent?: boolean; unanswered?: number; recipients?: number; sentAt?: string | null; code?: string }
type ListBody = { familyReminder?: { sentAt: string | null; offered: boolean } }

/** The captured e-mails to `address` about `session` that carry a personal declaration link (not, e.g., a cancellation). */
const linkMails = (address: string, session: string) =>
  emailsTo(address, session).filter((mail) => mail.links.some((link) => link.includes('/club/d/')))

const remind = (request: Parameters<typeof call>[0], token: string, occurrenceId: string) =>
  call<RemindBody>(request, 'POST', `/api/activities/occurrences/${occurrenceId}/remind-unanswered`, token, {
    data: {},
  })

test('ISSUE-2101 the coach reminds only the unanswered families, once per session, never outside their groups or for a training, cancelled or started session', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-2101')
  try {
    const admin = club.adminToken
    const family = await familyFor(request, club)
    expect((await updateClubSettings(request, admin, { defaultLocale: 'en' })).status).toBe(200)
    const coordinator = family.academyCoordinator.token
    const coach = family.coach.token
    const matchDate = addDays(calendarDate(), 3)
    const newMatch = async (name: string, startTime: string) => {
      const activity = await createActivity(request, coordinator, {
        groupId: family.zaki,
        name,
        type: 'match',
        placeId: family.pitch,
        startsOn: matchDate,
        startTime,
        endTime: `${String(Number(startTime.slice(0, 2)) + 1)}:30`,
      })
      const [session] = await sessionsOf(request, club, activity.id)
      return session.id
    }

    // --- A match in three days: the other family answers, the Kowalski wards do not ---
    const match = await newMatch('Mecz przypomnienie', '10:00')
    const answered = await declare(request, family.other.guardian.token, {
      occurrenceId: match,
      personId: family.other.child.personId,
      declared: 'no',
    })
    expect(answered.status, JSON.stringify(answered.body)).toBe(201)
    const before = await readAttendanceList(request, coach, match)
    expect(before.status, JSON.stringify(before.body)).toBe(200)
    expect((before.body as ListBody).familyReminder).toEqual({ sentAt: null, offered: true })

    // Two parallel requests (the coach and the coordinator): one sends, the other finds the mark.
    const [first, second] = await Promise.all([remind(request, coach, match), remind(request, coordinator, match)])
    const answers = [first, second].sort((a, b) => a.status - b.status)
    expect(
      answers.map((answer) => answer.status),
      JSON.stringify(answers.map((a) => a.body)),
    ).toEqual([200, 409])
    expect(answers[0].body).toMatchObject({ sent: true, unanswered: 2, recipients: 1 })
    expect(typeof answers[0].body?.sentAt).toBe('string')
    expect(answers[1].body).toMatchObject({ code: 'family_reminder_already_sent', sentAt: answers[0].body?.sentAt })

    // The guardian of the two unanswered wards gets one link, which opens the session for both; the family that
    // answered gets nothing.
    const [mail] = await awaitEmails(family.guardian.email, 'Mecz przypomnienie')
    const page1 = await publicCall('GET', linkApi(tokenFromEmail(mail)))
    expect(page1.status, page1.text).toBe(200)
    expect(((page1.body?.persons as { id: string }[]) ?? []).map((person) => person.id).sort()).toEqual(
      [family.younger.personId, family.elder.personId].sort(),
    )
    expect(linkMails(family.other.guardian.email, 'Mecz przypomnienie')).toHaveLength(0)

    // A third request is refused too, and the list says when the reminder went out.
    const third = await remind(request, coach, match)
    expect(third.status, JSON.stringify(third.body)).toBe(409)
    expect(third.body?.code).toBe('family_reminder_already_sent')
    const after = await readAttendanceList(request, coach, match)
    expect((after.body as ListBody).familyReminder).toEqual({ sentAt: answers[0].body?.sentAt, offered: false })
    expect(linkMails(family.guardian.email, 'Mecz przypomnienie')).toHaveLength(1)

    // --- Negative paths ---
    // The instructor of the pool group: not their session.
    const foreign = await remind(request, family.instructor.token, match)
    expect(foreign.status, JSON.stringify(foreign.body)).toBe(403)
    expect(foreign.body?.code).toBe('scope_denied')
    // A training has no "no answer".
    const training = await createActivity(request, coordinator, {
      groupId: family.zaki,
      name: 'Trening przypomnienie',
      type: 'training',
      placeId: family.pitch,
      startsOn: matchDate,
      startTime: '17:00',
      endTime: '18:00',
    })
    const [trainingSession] = await sessionsOf(request, club, training.id)
    const noAnswerKind = await remind(request, coach, trainingSession.id)
    expect(noAnswerKind.status, JSON.stringify(noAnswerKind.body)).toBe(409)
    expect(noAnswerKind.body?.code).toBe('family_reminder_not_confirm')
    expect((await readAttendanceList(request, coach, trainingSession.id)).body).toMatchObject({
      familyReminder: { sentAt: null, offered: false },
    })
    // A cancelled match.
    const cancelledMatch = await newMatch('Mecz odwołany', '12:00')
    const lock = (await getOccurrence(request, admin, cancelledMatch)).body?.updatedAt
    const cancelled = await cancelOccurrence(request, admin, cancelledMatch, 'Boisko zamknięte', lock)
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    const closed = await remind(request, coach, cancelledMatch)
    expect(closed.status, JSON.stringify(closed.body)).toBe(409)
    expect(closed.body?.code).toBe('family_reminder_closed')
    // A match that has started (the past cannot be reminded either).
    const startedMatch = await newMatch('Mecz trwa', '14:00')
    await startSession(startedMatch)
    const started = await remind(request, coach, startedMatch)
    expect(started.status, JSON.stringify(started.body)).toBe(409)
    expect(started.body?.code).toBe('family_reminder_closed')
    expect(linkMails(family.guardian.email, 'Mecz odwołany')).toHaveLength(0)
    expect(linkMails(family.guardian.email, 'Mecz trwa')).toHaveLength(0)

    // --- The page: a second match, nobody answered; the coach sends the reminder once ---
    const pageMatch = await newMatch('Mecz z listy', '19:00')
    await prepareForAccessibilityScan(page)
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/occurrences/${pageMatch}/attendance`)
    const button = page.getByTestId('club-attendance-remind')
    await expect(button).toBeVisible()
    // The button and its hint pass axe in both colour schemes and keep the phone page from scrolling sideways.
    const violations: Record<string, unknown> = {}
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await page.reload()
      await expect(button).toBeVisible()
      const found = await scanBlockingViolations(page, testInfo, { platformBaseline: true })
      if (found.length > 0) violations[colorScheme] = found
    }
    expect(violations).toEqual({})
    await expectNoPageOverflow(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await button.click()
    await page
      .getByRole('button', { name: uiText('activities.club.attendance.remind.confirm', { exact: true }) })
      .click()
    await expect(page.getByTestId('club-attendance-reminded')).toBeVisible()
    await expect(button).toHaveCount(0)
    await awaitEmails(family.guardian.email, 'Mecz z listy')
    await awaitEmails(family.other.guardian.email, 'Mecz z listy')
    await page.reload()
    await expect(page.getByTestId('club-attendance-reminded')).toBeVisible()
    await expect(page.getByTestId('club-attendance-remind')).toHaveCount(0)
    await expectNoPageOverflow(page)
  } finally {
    await club.cleanup()
  }
})
