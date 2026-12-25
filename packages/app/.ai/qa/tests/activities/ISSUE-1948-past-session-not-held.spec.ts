import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, cancelOccurrence, listOccurrences, readNotifications, weekdayOf } from '../_fixtures/activities'
import { familyFor, oneOff } from '../_fixtures/attendance'
import { calendarDate, call, createClub, signInAs } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { awaitEmails, listThreads } from '../_fixtures/communication'
import { capturedTo } from '../_fixtures/messaging'
import { uiText } from '../_fixtures/ui-text'

// Issue #1948 (phone UX review round 3, #1903): on the unsettled attendance list of a session whose end has passed,
// Marek, the coach of Żaki, records on the phone (375 px) that the session did not take place. The action, its hint and
// the confirmation say so instead of "will not take place"; the server decides by the session's end (`afterEnd: true`,
// `notified: 0`), and nobody is told: no in-app notice, no e-mail and no session thread message, for the coordinator,
// the guardians or the participants. The session counts as cancelled and leaves the unsettled list. A future session
// cancelled right after keeps today's text and notices, and is the barrier that shows the subscribers ran.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const SESSION_NOTICE = 'activities.occurrence_cancelled'

test('ISSUE-1948 an ended session is recorded as not held from the phone and nobody is told; a future one still is', async ({
  page,
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-1948')
  try {
    const family = await familyFor(request, club)
    const coordinator = family.academyCoordinator
    const past = await oneOff(request, club, coordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening nieodbyty',
      type: 'training',
      weekday: weekdayOf(addDays(calendarDate(), 1)),
      fromDaysAhead: 1,
      start: '17:00',
      end: '18:00',
    })
    const future = await oneOff(request, club, coordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening jutrzejszy',
      type: 'training',
      weekday: weekdayOf(addDays(calendarDate(), 2)),
      fromDaysAhead: 2,
      start: '17:00',
      end: '18:00',
    })
    const pastId = past.session.id
    // The first session ended yesterday and was never closed: it is on the unsettled list (24 hours after its end).
    await withClient(async (client) => {
      await client.query(
        `update activities_occurrences
            set occurrence_date = ((now() - interval '26 hours') at time zone 'Europe/Warsaw')::date,
                start_at = now() - interval '26 hours', end_at = now() - interval '25 hours'
          where id = $1`,
        [pastId],
      )
    })
    await expect
      .poll(async () =>
        (await listOccurrences(request, coordinator.token, '&unsettled=1')).items.map((item) => item.id),
      )
      .toContain(pastId)

    // --- Marek records it on the phone from the attendance list ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.goto(`/club/occurrences/${pastId}/attendance`)
    const section = page.getByTestId('club-attendance-cancel-section')
    await expect(section.getByTestId('club-session-cancel')).toHaveText(uiText('activities.club.session.notHeld'))
    await expect(section).toContainText(uiText('activities.club.session.notHeldHint'))
    await expect(section).not.toContainText(uiText('activities.club.session.cancelHint'))
    await section.getByTestId('club-session-cancel').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(uiText('activities.club.notHeld.title'))
    await expect(dialog).toContainText(uiText('activities.club.notHeld.warning'))
    await dialog.getByTestId('club-session-cancel-reason').fill('Boisko zamknięte')
    const answer = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/activities/occurrences/${pastId}/cancel`) &&
        response.request().method() === 'POST',
    )
    await expect(dialog.getByTestId('club-session-cancel-confirm')).toHaveText(
      uiText('activities.club.notHeld.confirm'),
    )
    await dialog.getByTestId('club-session-cancel-confirm').click()
    const response = await answer
    expect(response.status()).toBe(200)
    expect(await response.json()).toMatchObject({
      status: 'cancelled',
      actingRole: 'coach',
      notified: 0,
      afterEnd: true,
    })
    await expect(page.getByTestId('club-attendance-announcement')).toHaveText(uiText('activities.club.notHeld.done'))
    await expect(page.getByTestId('club-attendance-cancelled')).toContainText('Boisko zamknięte')

    // It counts as cancelled and leaves the unsettled list.
    const detail = await call<{ status?: string }>(
      request,
      'GET',
      `/api/activities/occurrences/${pastId}`,
      coordinator.token,
    )
    expect(detail.body?.status).toBe('cancelled')
    expect(
      (await listOccurrences(request, coordinator.token, '&unsettled=1')).items.map((item) => item.id),
    ).not.toContain(pastId)

    // --- A future session keeps today's notices; its notice and thread are the barrier for the checks below ---
    const marekToken = await signInAs(request, club, family.coach.userId, family.coach.email)
    const cancelledFuture = await cancelOccurrence(
      request,
      marekToken,
      future.session.id,
      'Brak sędziego',
      future.session.updatedAt,
    )
    expect(cancelledFuture.status, JSON.stringify(cancelledFuture.body)).toBe(200)
    expect(cancelledFuture.body).toMatchObject({ afterEnd: false })
    expect((cancelledFuture.body as { notified?: number }).notified).toBeGreaterThan(0)
    await expect
      .poll(
        async () =>
          (
            await readNotifications(
              request,
              coordinator.token,
              `&type=${SESSION_NOTICE}&sourceEntityId=${future.session.id}`,
            )
          ).length,
        { timeout: 60_000, message: 'the coordinator has the future session notice' },
      )
      .toBe(1)
    await awaitEmails(coordinator.email, 'Trening jutrzejszy')
    await expect
      .poll(
        async () =>
          (await listThreads(request, club.adminToken, `&scopeType=occurrence&scopeId=${future.session.id}`)).length,
        { timeout: 60_000, message: 'the future session thread exists' },
      )
      .toBe(1)

    // Nobody was told about the ended session: no in-app notice, no e-mail, no thread message.
    const pastNotice = `&type=${SESSION_NOTICE}&sourceEntityId=${pastId}`
    expect(await readNotifications(request, coordinator.token, pastNotice)).toEqual([])
    const guardianToken = await signInAs(request, club, family.guardian.userId, family.guardian.email)
    expect(await readNotifications(request, guardianToken, pastNotice)).toEqual([])
    const everyone = [coordinator.email, family.guardian.email, family.other.guardian.email]
    expect(capturedTo(everyone).filter((mail) => mail.subject.includes('Trening nieodbyty'))).toEqual([])
    expect(await listThreads(request, club.adminToken, `&scopeType=occurrence&scopeId=${pastId}`)).toEqual([])
  } finally {
    await club.cleanup()
  }
})
