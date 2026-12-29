import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { create as createStructure, signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { signedInStaff } from '../_fixtures/groups'
import { getMe, putMe } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'

// Issue #2051 (gap analysis round 3, P29): `/club/profile` has a "Help" section whose first link opens the guide of
// `docs/help/` for the reader's role in the reader's interface language, and whose second link opens the index of all
// guides. A treasurer gets the treasurer's first month, a section coordinator the coordinator's launch week, each in
// Polish and English; both links open in a new tab. The section fits 375 px and passes axe in both languages.

const HELP_BASE = 'https://github.com/wladku/Vereino/blob/main/docs/help'

async function setProfileLocale(request: APIRequestContext, token: string, locale: 'pl' | 'en') {
  const me = await getMe(request, token)
  const saved = await putMe(
    request,
    token,
    { preferredLocale: locale },
    (me.body as { person?: { updatedAt?: string | null } } | null)?.person?.updatedAt,
  )
  expect(saved.status, JSON.stringify(saved.body)).toBe(200)
}

async function expectHelpLinks(page: Page, locale: 'pl' | 'en', guide: string) {
  await page.goto('/club/profile')
  const help = page.getByTestId('club-profile-help')
  await expect(help.getByRole('heading', { level: 2 })).toHaveText(uiTextIn(locale, 'people.club.profile.help.title'))
  const guideLink = help.getByTestId('club-profile-help-guide')
  await expect(guideLink).toHaveAttribute('href', `${HELP_BASE}/${locale}/${guide}`)
  await expect(guideLink).toContainText(uiTextIn(locale, 'people.club.profile.help.guide'))
  await expect(guideLink).toHaveAttribute('target', '_blank')
  await expect(guideLink).toHaveAttribute('rel', 'noopener noreferrer')
  const indexLink = help.getByTestId('club-profile-help-index')
  await expect(indexLink).toHaveAttribute('href', `${HELP_BASE}/${locale}/README.md`)
  await expect(indexLink).toContainText(uiTextIn(locale, 'people.club.profile.help.index'))
  for (const link of [guideLink, indexLink]) {
    const box = await link.boundingBox()
    expect(box?.height ?? 0, 'help link height').toBeGreaterThanOrEqual(44)
  }
}

test('ISSUE-2051 the profile Help link opens the guide for the treasurer and the coordinator, in their language', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-2051-help')
  try {
    const section = await createStructure(request, club.adminToken, 'sections', { name: 'Piłka nożna' })
    const treasurer = await signedInStaff(request, club, {
      firstName: 'Beata',
      lastName: 'Skarbnik',
      role: 'treasurer',
    })
    const coordinator = await signedInStaff(request, club, {
      firstName: 'Kamil',
      lastName: 'Koordynator',
      role: 'coordinator',
      sectionId: section,
    })

    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })

    const treasurerPassword = await signInBrowser(page, request, club, treasurer.userId, treasurer.email)
    const treasurerToken = await getAuthToken(request, treasurer.email, treasurerPassword)
    const violations: Record<string, unknown> = {}
    for (const locale of ['pl', 'en'] as const) {
      await setProfileLocale(request, treasurerToken, locale)
      await expectHelpLinks(page, locale, 'treasurer-first-month.md')
      await expectNoPageOverflow(page, 375)
      await page.getByTestId('club-profile-help').scrollIntoViewIfNeeded()
      await testInfo.attach(`profile-help-treasurer-${locale}`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      })
      Object.assign(
        violations,
        await scanInColorSchemes(
          page,
          testInfo,
          `/club/profile help (${locale})`,
          async () => {
            await expect(page.getByTestId('club-profile-help')).toBeVisible()
          },
          { platformBaseline: true },
        ),
      )
    }
    expect(violations).toEqual({})

    const coordinatorPassword = await switchBrowserUser(page, request, club, coordinator.userId, coordinator.email)
    const coordinatorToken = await getAuthToken(request, coordinator.email, coordinatorPassword)
    for (const locale of ['pl', 'en'] as const) {
      await setProfileLocale(request, coordinatorToken, locale)
      await expectHelpLinks(page, locale, 'coordinator-launch-week.md')
    }
  } finally {
    await club.cleanup()
  }
})
