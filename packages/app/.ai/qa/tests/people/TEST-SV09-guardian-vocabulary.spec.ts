import { expect, test, type Page } from '@playwright/test'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { firstSession, weeklySeries } from '../_fixtures/attendance'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { updateClubSettings } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'
import { mixedClub } from '../_fixtures/vocabulary'

// TEST-SV09 (section vocabulary spec REQ-SV09, phase 2; #1682): the guardian of a child in the swimming group and in
// Żaki (football) reads the child's swimming session in the swimming words ("Instructor") and the football session
// in today's words ("Coach"); the guardian's own profile, a screen about all wards, says the club's words — the
// neutral "prowadzącym zajęcia", since the club's sections differ. Both locales, 375 px, no console error and no
// refused API call.
test.describe.configure({ timeout: 420_000 })

function watch(page: Page): { errors: string[] } {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('response', (response) => {
    const url = response.url()
    if (url.includes('/api/') && (response.status() === 403 || response.status() === 404)) {
      errors.push(`${String(response.status())} ${url}`)
    }
  })
  return { errors }
}

test("TEST-SV09 a guardian reads the child's swimming session in the swimming words and the profile in the club's", async ({
  page,
  request,
}) => {
  test.setTimeout(420_000)
  const club = await createClub(request, 'test-sv09')
  try {
    const family = await mixedClub(request, club)
    const swim = firstSession(
      (
        await weeklySeries(request, club, family.poolCoordinator.token, {
          groupId: family.poolGroup,
          placeId: family.poolPlace,
          name: 'Basen — zajęcia',
          type: 'training',
          weekday: 'TH',
          start: '18:00',
          end: '19:00',
        })
      ).sessions,
    )
    const football = firstSession(
      (
        await weeklySeries(request, club, family.academyCoordinator.token, {
          groupId: family.zaki,
          placeId: family.pitch,
          name: 'Trening Żaków',
          type: 'training',
          weekday: 'TU',
          start: '17:00',
          end: '18:30',
        })
      ).sessions,
    )

    const guardianPage = watch(page)
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    await page.goto('/club')
    const origin = new URL(page.url()).origin
    const switchLocale = async (locale: 'pl' | 'en') => {
      expect((await updateClubSettings(request, club.adminToken, { defaultLocale: locale })).status).toBe(200)
      await page.context().addCookies([{ name: 'locale', value: locale, url: origin }])
    }

    for (const locale of ['pl', 'en'] as const) {
      await switchLocale(locale)
      for (const [id, key] of [
        [swim.id, 'activities.club.session.coach__instruction'],
        [football.id, 'activities.club.session.coach'],
      ] as const) {
        await page.goto(`/club/occurrences/${id}`)
        await expect(page.getByTestId('club-session-title')).toBeVisible()
        await expect(page.locator('html')).toHaveAttribute('lang', locale)
        await expect(
          page
            .locator('dt')
            .filter({ hasText: uiTextIn(locale, key) })
            .first(),
        ).toBeVisible()
        await expectNoPageOverflow(page)
      }

      await page.goto('/club/profile')
      await expect(
        page.getByText(uiTextIn(locale, 'people.club.profile.consents.shareContactWithCoaches__classes'), {
          exact: true,
        }),
      ).toBeVisible()
      await expectNoPageOverflow(page)
    }
    expect(guardianPage.errors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
