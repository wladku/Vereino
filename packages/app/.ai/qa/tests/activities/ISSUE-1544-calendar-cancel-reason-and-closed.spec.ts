import { expect, test, type Page } from '@playwright/test'
import { addDays, cancelOccurrence, weekdayOf } from '../_fixtures/activities'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { familyFor, oneOff, startNow } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { updateClubSettings } from '../_fixtures/members'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// Issue #1544 (README M-03, mockup shared session card, D-031): the member calendar reads like Today (M-02). A
// guardian on a phone (375 px) sees a cancelled session's card read "Cancelled: {reason}" and a planned session that has
// started carry "Declarations closed", in both locales. The coach's calendar of the same started session is unchanged
// (no "Declarations closed" badge).
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const CANCELLED = 'Trening odwołany 1544'
const STARTED = 'Mecz rozpoczęty 1544'
const REASON = 'Boisko zamknięte'

function card(page: Page, title: string) {
  return page.getByTestId('calendar-item').filter({ hasText: title })
}

test('ISSUE-1544 M-03 a cancelled card shows its reason and a started one "Declarations closed"; staff unchanged', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1544')
  try {
    const family = await familyFor(request, club)
    const today = calendarDate()
    const tomorrow = addDays(today, 1)
    const cancelled = await oneOff(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: CANCELLED,
      type: 'training',
      weekday: weekdayOf(tomorrow),
      fromDaysAhead: 1,
      start: '17:00',
      end: '18:00',
    })
    const started = await oneOff(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: STARTED,
      type: 'match',
      weekday: weekdayOf(tomorrow),
      fromDaysAhead: 1,
      start: '10:00',
      end: '11:30',
    })
    const cancel = await cancelOccurrence(
      request,
      family.academyCoordinator.token,
      cancelled.session.id,
      REASON,
      cancelled.session.updatedAt,
    )
    expect(cancel.status, JSON.stringify(cancel.body)).toBe(200)
    // `startNow` may move the session up to nine hours back, so the range holds yesterday to tomorrow.
    await startNow(request, club, started.session.id)
    const range = `from=${addDays(today, -1)}&to=${tomorrow}`

    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/calendar?${range}`)
    const origin = new URL(page.url()).origin

    for (const locale of ['en', 'pl'] as const) {
      // A member page follows the club's default locale (the guardian has no preferred one, DD-34) and the cookie;
      // `<html lang>` proves the switch.
      expect((await updateClubSettings(request, club.adminToken, { defaultLocale: locale })).status).toBe(200)
      await page.context().addCookies([{ name: 'locale', value: locale, url: origin }])
      await page.goto(`/club/calendar?${range}`)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      const cancelledCard = card(page, CANCELLED)
      await expect(cancelledCard.getByTestId('calendar-item-note-cancel-reason')).toHaveText(
        uiTextIn(locale, 'activities.club.today.cancelledReason').replace('{reason}', REASON),
      )
      const startedCard = card(page, STARTED)
      await expect(
        startedCard.getByText(uiTextIn(locale, 'activities.club.today.closed'), { exact: true }),
      ).toBeVisible()
      // A started session offers no declaration buttons and the cancelled one no "closed" badge.
      await expect(startedCard.getByRole('button')).toHaveCount(0)
      await expect(cancelledCard.getByText(uiText('activities.club.today.closed', { exact: true }))).toHaveCount(0)
      await expect(startedCard.getByTestId('calendar-item-note-cancel-reason')).toHaveCount(0)
      await expectNoPageOverflow(page)
    }

    // The coach's calendar of the same sessions: no "Declarations closed" badge, no reason note (out of scope).
    await page.context().clearCookies()
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/calendar?as=coach&${range}`)
    const coachStarted = card(page, STARTED)
    await expect(coachStarted).toBeVisible()
    await expect(coachStarted.getByText(uiText('activities.club.today.closed', { exact: true }))).toHaveCount(0)
    await expect(card(page, CANCELLED).getByTestId('calendar-item-note-cancel-reason')).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
