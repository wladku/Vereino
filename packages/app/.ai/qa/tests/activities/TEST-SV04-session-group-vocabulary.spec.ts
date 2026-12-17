import { expect, test, type Page } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { weeklySeries, firstSession } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { createGuardianship } from '../_fixtures/people'
import { uiTextIn } from '../_fixtures/ui-text'
import { mixedClub } from '../_fixtures/vocabulary'

// TEST-SV04 (section vocabulary spec REQ-SV02, REQ-SV05, J-SV01 steps 1–3; #1680): the instructor coaches the swimming
// team "Delfinki" and the football team "Żaki" of one club. On the swimming session the coach row says "Instructor"
// and the cancel dialog names the "instruktor"; on the football session both keep today's words. On the group pages
// the coach's role reads "Instruktor" in Delfinki and "Trener" in Żaki. Both locales, 375 px and desktop, light and
// dark, no console error and no refused API call. Phase 2 (REQ-SV04, J-SV01 step 4; #1682): once the instructor also
// guards a ward, the member context switcher offers "jako prowadzący", because the instructor's coach sections differ.
test.describe.configure({ timeout: 420_000 })

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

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

test('TEST-SV04 a swimming session and group speak "instruktor", a football one "trener"', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(420_000)
  const club = await createClub(request, 'test-sv04')
  try {
    const family = await mixedClub(request, club)
    const delfinki = await createGroup(request, club.adminToken, {
      sectionId: family.pool,
      name: 'Delfinki',
      kind: 'team',
    })
    await addMembership(request, club.adminToken, {
      groupId: delfinki,
      personId: family.instructor.personId,
      role: 'coach',
      validFrom: calendarDate(-30),
    })
    const swim = firstSession(
      (
        await weeklySeries(request, club, family.poolCoordinator.token, {
          groupId: delfinki,
          placeId: family.poolPlace,
          name: 'Delfinki — trening',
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

    const instructorPage = watch(page)
    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, family.instructor.userId, family.instructor.email)
    await prepareForAccessibilityScan(page)
    await page.goto(`/club/occurrences/${swim.id}?as=coach`)
    const origin = new URL(page.url()).origin
    // The club's default locale and the cookie agree (the user has no preferred one, DD-34), as in ISSUE-1464.
    const switchLocale = async (locale: 'pl' | 'en') => {
      expect((await updateClubSettings(request, club.adminToken, { defaultLocale: locale })).status).toBe(200)
      await page.context().addCookies([{ name: 'locale', value: locale, url: origin }])
    }

    const sessionCase = async (id: string, vocabulary: 'instruction' | null) => {
      const key = (base: string) => (vocabulary ? `${base}__${vocabulary}` : base)
      for (const locale of ['pl', 'en'] as const) {
        await switchLocale(locale)
        await page.goto(`/club/occurrences/${id}?as=coach`)
        await expect(page.getByTestId('club-session-title')).toBeVisible()
        await expect(page.locator('html')).toHaveAttribute('lang', locale)
        await expect(
          page
            .locator('dt')
            .filter({ hasText: uiTextIn(locale, key('activities.club.session.coach')) })
            .first(),
        ).toBeVisible()
        await page.getByTestId('club-session-cancel').click()
        const dialog = page.getByRole('dialog')
        await expect(dialog).toContainText(uiTextIn(locale, key('activities.club.cancel.warning')))
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expectNoPageOverflow(page)
      }
    }

    const groupCase = async (groupId: string, vocabulary: 'instruction' | null) => {
      const roleKey = vocabulary ? `groups.memberships.role.coach__${vocabulary}` : 'groups.memberships.role.coach'
      for (const locale of ['pl', 'en'] as const) {
        await switchLocale(locale)
        await page.goto(`/club/groups/${groupId}`)
        const row = page.locator(`[data-testid="club-roster-member"][data-person-id="${family.instructor.personId}"]`)
        // The role line starts with the role ("Instruktor · 34 lata"); the name above it is Irena Instruktor.
        const role = new RegExp(`^${escapeRegExp(uiTextIn(locale, roleKey))}( ·|$)`)
        await expect(row.locator('p', { hasText: role })).toHaveCount(1)
        await expectNoPageOverflow(page)
      }
    }

    for (const size of [
      { width: 375, height: 812 },
      { width: 1280, height: 900 },
    ]) {
      await page.setViewportSize(size)
      await sessionCase(swim.id, 'instruction')
      await sessionCase(football.id, null)
      await groupCase(delfinki, 'instruction')
      await groupCase(family.zaki, null)
    }

    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/occurrences/${swim.id}?as=coach`)
    const violations = await scanInColorSchemes(
      page,
      testInfo,
      '/club/occurrences/[id] (swimming vocabulary)',
      async () => {
        await expect(page.getByTestId('club-session-title')).toBeVisible()
      },
    )
    expect(violations).toEqual({})
    expect(instructorPage.errors).toEqual([])

    // The member context switcher (phase 2), last, because the ward changes the instructor's member pages: a coach
    // with a ward gets "as member" and the coach context, whose label follows the person rule — football and swimming
    // differ, so the club's neutral words.
    await createGuardianship(request, club.adminToken, {
      guardianPersonId: family.instructor.personId,
      wardPersonId: family.other.child.personId,
      isPrimaryPayer: false,
      consents: { regulations: true },
      validFrom: calendarDate(-30),
    })
    for (const locale of ['pl', 'en'] as const) {
      await switchLocale(locale)
      await page.goto('/club')
      const context = page.locator('#club-switcher-context')
      await expect(context).toBeVisible()
      await context.click()
      await expect(
        page.getByRole('option', { name: uiTextIn(locale, 'people.club.nav.contextCoach__classes'), exact: true }),
      ).toBeVisible()
      await expect(
        page.getByRole('option', { name: uiTextIn(locale, 'people.club.nav.contextCoach'), exact: true }),
      ).toHaveCount(0)
      await page.keyboard.press('Escape')
    }
  } finally {
    await club.cleanup()
  }
})
