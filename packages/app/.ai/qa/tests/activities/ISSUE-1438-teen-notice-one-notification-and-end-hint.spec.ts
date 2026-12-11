import { expect, test } from '@playwright/test'
import { CLUB_ZONE, addDays, readNotifications, weekdayOf } from '../_fixtures/activities'
import { attendanceRowsOf, createNotice } from '../_fixtures/absence-notices'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { createPolicy, familyFor, upcoming, weeklySeries } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'

// #1438 (follow-up of the manual QA of PR #1431, absence notices DD-AN10): under the group policy `guardian_confirm`
// Kuba (16, own account) reports his own absence from today. His guardian is asked to confirm each covered session
// (`activities.guardian_confirmation_needed`) and gets no second notification for the same notice
// (`activities.absence_notice_by_other`). The coach's notice for Hania still tells the guardian (the control that the
// subscriber ran). On a 375 px phone the guardian opens Kuba's notice: "… is back from today" is disabled, because the
// notice starts today, and a localized hint next to it explains why and points to withdrawing.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: CLUB_ZONE })

const CONFIRM = 'activities.guardian_confirmation_needed'
const BY_OTHER = 'activities.absence_notice_by_other'

test('ISSUE-1438 a teen’s own notice sends the guardian only the confirmation requests; the disabled "back from today" explains itself', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1438')
  try {
    const family = await familyFor(request, club)
    const today = calendarDate()
    const series = await weeklySeries(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening 1438',
      type: 'training',
      weekday: weekdayOf(addDays(today, 3)),
      start: '17:00',
      end: '18:30',
    })
    const startsOn = today
    const endsOn = addDays(today, 11)
    const inRange = upcoming(series.sessions)
      .filter((session) => String(session.occurrenceDate) >= startsOn && String(session.occurrenceDate) <= endsOn)
      .map((session) => session.id)
    expect(inRange).toHaveLength(2)
    await createPolicy(request, club.adminToken, {
      scope: 'group',
      groupId: family.zaki,
      minorDeclarationMode: 'guardian_confirm',
      confirmTimeoutHours: 24,
      defaultAfterTimeout: 'declared',
    })

    // Kuba reports his own absence from today: each covered session waits for the guardian.
    const own = await createNotice(request, family.elder.token, {
      personId: family.elder.personId,
      kind: 'range',
      startsOn,
      endsOn,
      category: 'illness',
    })
    expect(own.status, JSON.stringify(own.body)).toBe(201)
    const ownId = String(own.body?.id)
    const rows = await attendanceRowsOf(club, family.elder.personId, inRange)
    for (const id of inRange) {
      expect(rows.get(id)).toMatchObject({ declaration_status: 'pending_guardian', absence_notice_id: ownId })
    }
    await expect
      .poll(async () => (await readNotifications(request, family.guardian.token, `&type=${CONFIRM}`)).length, {
        timeout: 30_000,
      })
      .toBe(inRange.length)

    // The control: the coach reports Hania's absence, so the guardian is told by `absence_notice_by_other`.
    const byCoach = await createNotice(request, family.coach.token, {
      personId: family.younger.personId,
      kind: 'range',
      startsOn: addDays(today, 1),
      endsOn,
      category: 'other',
    })
    expect(byCoach.status, JSON.stringify(byCoach.body)).toBe(201)
    const coachId = String(byCoach.body?.id)
    await expect
      .poll(
        async () =>
          (await readNotifications(request, family.guardian.token, `&type=${BY_OTHER}&sourceEntityId=${coachId}`))
            .length,
        { timeout: 30_000 },
      )
      .toBe(1)
    // Kuba's own notice sent no second notification.
    expect(
      await readNotifications(request, family.guardian.token, `&type=${BY_OTHER}&sourceEntityId=${ownId}`),
    ).toEqual([])

    // On the phone the disabled "back from today" carries its reason.
    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/absence-notices/${ownId}`)
    await expect(page.getByTestId('absence-notice-form')).toBeVisible()
    const end = page.getByTestId('absence-notice-end')
    await expect(end).toBeDisabled()
    const hint = page.getByTestId('absence-notice-end-hint')
    await expect(hint).toBeVisible()
    await expect(hint).toHaveText(uiText('activities.absenceNotices.form.endNotYet', { exact: true }))
    const hintId = await hint.getAttribute('id')
    expect(hintId).toBeTruthy()
    await expect(end).toHaveAttribute('aria-describedby', String(hintId))
    await expect(page.getByTestId('absence-notice-withdraw')).toBeEnabled()
    await expectNoPageOverflow(page)
    expect(errors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
