import { expect, test, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { birthDateTurning, calendarDate, createClub, createPerson, createStaff } from '../_fixtures/club'
import { create as createStructure, signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { getMe, putMe } from '../_fixtures/members'
import { createGuardianship } from '../_fixtures/people'
import { uiTextIn } from '../_fixtures/ui-text'

// Issue #1468 (phone review #1458): `/club/profile` on a phone opens with a jump list (Details · Consents · Wards ·
// Notifications (only with `web_push`'s section on the page) · Account), each link at least 44 px and landing on its section
// with the heading in view. An adult guardian who takes part in no group keeps "My consents" and the own medical block
// open (owner decision 2026-12-12) but the missing certificate shows a neutral tag, not red; an adult participant still
// sees red.

async function setProfileLocale(request: Parameters<typeof getMe>[0], token: string, locale: 'pl' | 'en') {
  const me = await getMe(request, token)
  const saved = await putMe(
    request,
    token,
    { preferredLocale: locale },
    (me.body as { person?: { updatedAt?: string | null } } | null)?.person?.updatedAt,
  )
  expect(saved.status, JSON.stringify(saved.body)).toBe(200)
}

async function expectJumpLands(page: Page, key: string, headingId: string) {
  const link = page.getByTestId(`club-profile-jump-${key}`)
  const box = await link.boundingBox()
  expect(box?.height ?? 0, `jump link ${key} height`).toBeGreaterThanOrEqual(44)
  await link.click()
  await expect(page.locator(`#${headingId}`)).toBeInViewport()
  await page.evaluate(() => {
    window.scrollTo(0, 0)
  })
}

test('ISSUE-1468 profile on a phone: jump list, and a neutral medical status for a guardian who does not train', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-1468-profile')
  try {
    const token = club.adminToken
    const today = calendarDate()
    const section = await createStructure(request, token, 'sections', { name: 'Akademia' })
    const group = await createGroup(request, token, { sectionId: section, name: 'Orliki 1468', kind: 'team' })
    const guardian = await createStaff(request, club, {
      firstName: 'Rodzic',
      lastName: 'Testowy',
      birthDate: birthDateTurning(40),
    })
    const wardId = await createPerson(request, token, {
      firstName: 'Dziecko',
      lastName: 'Testowe',
      birthDate: birthDateTurning(9),
    })
    await createGuardianship(request, token, {
      guardianPersonId: guardian.personId,
      wardPersonId: wardId,
      isPrimaryPayer: true,
      validFrom: today,
    })
    await addMembership(request, token, { groupId: group, personId: wardId, role: 'participant', validFrom: today })
    const player = await createStaff(request, club, {
      firstName: 'Dorosły',
      lastName: 'Zawodnik',
      birthDate: birthDateTurning(30),
    })
    await addMembership(request, token, {
      groupId: group,
      personId: player.personId,
      role: 'participant',
      validFrom: today,
    })

    const password = await signInBrowser(page, request, club, guardian.userId, guardian.email)
    const guardianToken = await getAuthToken(request, guardian.email, password)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    const violations: Record<string, unknown> = {}
    for (const locale of ['pl', 'en'] as const) {
      await setProfileLocale(request, guardianToken, locale)
      await page.goto('/club/profile')
      const jump = page.getByTestId('club-profile-jump')
      await expect(jump).toBeVisible()
      await expect(jump.getByRole('link')).toHaveText([
        uiTextIn(locale, 'people.club.profile.jump.details'),
        uiTextIn(locale, 'people.club.profile.jump.consents'),
        uiTextIn(locale, 'people.club.profile.jump.wards'),
        uiTextIn(locale, 'people.club.profile.jump.notifications'),
        // The calendar feed section (#1827), on while `VEREINO_CALENDAR_FEEDS` is on in the test app.
        uiTextIn(locale, 'people.club.profile.jump.calendar'),
        uiTextIn(locale, 'people.club.profile.jump.account'),
      ])
      // The own consents and the own medical block stay open; the missing certificate is neutral, not red.
      await expect(page.getByTestId('club-profile-own-consents')).toBeVisible()
      const status = page.getByTestId('club-medical-status')
      await expect(status).toHaveAttribute('data-medical-status', 'red')
      await expect(status).toHaveAttribute('data-medical-tone', 'neutral')
      await expectNoPageOverflow(page, 375)
      Object.assign(
        violations,
        await scanInColorSchemes(
          page,
          testInfo,
          `/club/profile jump list (${locale})`,
          async () => {
            await expect(page.getByTestId('club-profile-jump')).toBeVisible()
          },
          { platformBaseline: true },
        ),
      )
    }
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await expectJumpLands(page, 'details', 'club-profile-details')
    await expectJumpLands(page, 'consents', 'club-profile-consents')
    await expectJumpLands(page, 'wards', 'club-profile-wards')
    await expectJumpLands(page, 'notifications', 'club-profile-push')
    await expectJumpLands(page, 'calendar', 'club-profile-calendar-feed')
    await expectJumpLands(page, 'account', 'club-profile-password')
    expect(violations).toEqual({})

    // An adult participant: the consents link goes to "My consents", no wards link, and the missing certificate is red.
    await switchBrowserUser(page, request, club, player.userId, player.email)
    await page.goto('/club/profile')
    const jump = page.getByTestId('club-profile-jump')
    await expect(jump.getByTestId('club-profile-jump-wards')).toHaveCount(0)
    await expectJumpLands(page, 'consents', 'club-profile-own-consents')
    await expect(page.getByTestId('club-medical-status')).toHaveAttribute('data-medical-tone', 'error')

    // From `sm` up the list is hidden.
    await page.setViewportSize({ width: 1024, height: 900 })
    await expect(page.getByTestId('club-profile-jump')).toBeHidden()
  } finally {
    await club.cleanup()
  }
})
