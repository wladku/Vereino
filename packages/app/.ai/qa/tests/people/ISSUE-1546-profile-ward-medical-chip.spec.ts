import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { familyFor } from '../_fixtures/attendance'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { calendarDate, createClub } from '../_fixtures/club'
import { guardianMedicalConsent, putMedical, wardOf } from '../_fixtures/medical'
import { signInBrowser } from '../_fixtures/club-structure'
import { getMe, putMe } from '../_fixtures/members'
import { uiText } from '../_fixtures/ui-text'

// #1546 (README M-10, M-23; mockup ward card): on `/club/profile` each ward card of "Wards and consents" shows the
// ward's sports medical certificate chip with the same word and tone as the ward page — here red "expired" for the
// younger ward (a date in the past) and green "valid" for the elder — at 375 px in Polish and English, light and dark
// (axe), and the chip matches the status tag of `/club/wards/[personId]`.
test.describe.configure({ timeout: 300_000 })

test('ISSUE-1546 the profile ward cards show the medical certificate chip', async ({ page, request }, testInfo) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-1546')
  try {
    const family = await familyFor(request, club)
    const younger = family.younger.personId
    const elder = family.elder.personId
    await guardianMedicalConsent(request, family.guardian.token, younger, true)
    await guardianMedicalConsent(request, family.guardian.token, elder, true)
    const expired = await putMedical(
      request,
      family.guardian.token,
      younger,
      calendarDate(-3),
      (await wardOf(request, family.guardian.token, younger)).medical?.updatedAt ?? null,
    )
    expect(expired.status, JSON.stringify(expired.body)).toBe(200)
    const valid = await putMedical(
      request,
      family.guardian.token,
      elder,
      calendarDate(120),
      (await wardOf(request, family.guardian.token, elder)).medical?.updatedAt ?? null,
    )
    expect(valid.status, JSON.stringify(valid.body)).toBe(200)

    const password = await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    const guardianToken = await getAuthToken(request, family.guardian.email, password)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    const chip = (personId: string) =>
      page.locator(`[data-testid="club-profile-ward-medical-status"][data-person-id="${personId}"]`)
    const violations: Record<string, unknown> = {}
    for (const locale of ['pl', 'en'] as const) {
      const me = await getMe(request, guardianToken)
      const saved = await putMe(
        request,
        guardianToken,
        { preferredLocale: locale },
        (me.body as { person?: { updatedAt?: string | null } } | null)?.person?.updatedAt,
      )
      expect(saved.status, JSON.stringify(saved.body)).toBe(200)
      await page.goto('/club/profile')
      await expect(page.getByTestId('club-profile-ward')).toHaveCount(2)
      await expect(chip(younger)).toHaveAttribute('data-medical-status', 'red')
      await expect(chip(younger)).toHaveAttribute('data-medical-state', 'expired')
      await expect(chip(younger)).toContainText(uiText('people.club.medical.state.expired'))
      await expect(chip(elder)).toHaveAttribute('data-medical-status', 'green')
      await expect(chip(elder)).toHaveAttribute('data-medical-state', 'valid')
      await expect(page.getByTestId('club-profile-ward-medical').first()).toContainText(
        uiText('people.club.profile.wards.medical'),
      )
      await expectNoPageOverflow(page, 375)
      Object.assign(
        violations,
        await scanInColorSchemes(
          page,
          testInfo,
          `/club/profile ward medical chips (${locale})`,
          async () => {
            await expect(chip(younger)).toBeVisible()
          },
          { platformBaseline: true },
        ),
      )
    }

    // The ward page shows the same word and tone as the card's chip.
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await page.goto('/club/profile')
    const cardText = (await chip(younger).innerText()).trim()
    await page.goto(`/club/wards/${younger}`)
    await expect(page.getByTestId('club-medical-status')).toHaveAttribute('data-medical-status', 'red')
    await expect(page.getByTestId('club-medical-status')).toHaveText(cardText)
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
