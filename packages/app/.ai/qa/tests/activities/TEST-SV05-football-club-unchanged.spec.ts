import { expect, test } from '@playwright/test'
import { cancelOccurrence, readNotifications } from '../_fixtures/activities'
import { familyFor, upcoming, weeklySeries } from '../_fixtures/attendance'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { updateClubSettings } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'
import { vocabularyOf } from '../_fixtures/vocabulary'

// TEST-SV05 (section vocabulary spec REQ-SV06, REQ-SV07, J-SV03; #1680): a club whose sections are all football sees
// today's words. The vocabulary map answers `sport` everywhere; the session page, its cancel dialog and the group page
// show the base keys' texts in both locales; a coach's cancellation stores the notification with the base `bodyKey`.
test.describe.configure({ timeout: 300_000 })

const SESSION_NOTICE = 'activities.occurrence_cancelled'

test('TEST-SV05 a football-only club keeps every text, and the stored notice key, as before', async ({
  page,
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sv05')
  try {
    // The TEST-008 family: "Akademia piłkarska" and "Basen", both with the default discipline (football).
    const family = await familyFor(request, club)
    for (const token of [club.adminToken, family.coach.token, family.guardian.token]) {
      const map = await vocabularyOf(request, token)
      expect(map.club).toBe('sport')
      expect(map.person).toEqual({ coach: 'sport', participant: 'sport' })
      for (const row of map.sections) expect(row.vocabulary).toBe('sport')
    }

    const series = await weeklySeries(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening Żaków',
      type: 'training',
      weekday: 'TU',
      start: '17:00',
      end: '18:30',
    })
    const [session, later] = upcoming(series.sessions)
    if (!session || !later) throw new Error('[test] the series has fewer than two upcoming sessions')

    // The coach cancels the later session (before the browser sign-in, which ends the coach's API tokens): the
    // coordinator's stored notice keeps the base key, with no vocabulary suffix (REQ-SV07).
    const cancelled = await cancelOccurrence(request, family.coach.token, later.id, 'Boisko zamknięte', later.updatedAt)
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    const query = `&type=${SESSION_NOTICE}&sourceEntityId=${later.id}`
    await expect
      .poll(async () => (await readNotifications(request, family.academyCoordinator.token, query)).length, {
        timeout: 30_000,
        message: 'the coordinator has the cancellation notice',
      })
      .toBe(1)
    const [notice] = await readNotifications(request, family.academyCoordinator.token, query)
    expect((notice as { bodyKey?: string | null }).bodyKey).toBe(
      'activities.notifications.occurrenceCancelled.bodyByCoach',
    )

    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/occurrences/${session.id}?as=coach`)
    const origin = new URL(page.url()).origin
    // The club's default locale and the cookie agree (the user has no preferred one, DD-34), as in ISSUE-1464.
    const useLocale = async (locale: 'pl' | 'en') => {
      expect((await updateClubSettings(request, club.adminToken, { defaultLocale: locale })).status).toBe(200)
      await page.context().addCookies([{ name: 'locale', value: locale, url: origin }])
    }
    for (const locale of ['pl', 'en'] as const) {
      await useLocale(locale)
      await page.goto(`/club/occurrences/${session.id}?as=coach`)
      await expect(page.getByTestId('club-session-title')).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(
        page
          .locator('dt')
          .filter({ hasText: uiTextIn(locale, 'activities.club.session.coach') })
          .first(),
      ).toBeVisible()
      await page.getByTestId('club-session-cancel').click()
      await expect(page.getByRole('dialog')).toContainText(uiTextIn(locale, 'activities.club.cancel.warning'))
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toBeHidden()

      await page.goto(`/club/groups/${family.zaki}`)
      const coachRow = page.locator(`[data-testid="club-roster-member"][data-person-id="${family.coach.personId}"]`)
      await expect(coachRow).toContainText(uiTextIn(locale, 'groups.memberships.role.coach'))
    }
  } finally {
    await club.cleanup()
  }
})
