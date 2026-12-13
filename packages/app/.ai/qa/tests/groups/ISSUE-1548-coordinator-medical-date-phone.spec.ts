import { expect, test, type Page } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { guardianMedicalConsent, medicalStatuses, personVersion, putMedical } from '../_fixtures/medical'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1548 (M-23 squad, D-031 §3): on the phone roster `/club/groups/[id]` the coordinator of the academy enters a
// player's medical certificate date in a bottom sheet — the date is required (summary, marked field), the chip turns
// green after the save, a stale lock closes the sheet through the conflict bar, and a player without a `medical`
// consent gets a disabled field that says why. The coach of the group reads the chips and the hint "the coordinator
// enters the medical dates" without one "Medical date" button. Neither sees a 403 (no response, no toast).
test.describe.configure({ timeout: 420_000 })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'

/** Collects every 403 the page receives, so a refused read can never hide behind a quiet UI. */
function forbiddenResponses(page: Page): string[] {
  const found: string[] = []
  page.on('response', (response) => {
    if (response.status() === 403) found.push(response.url())
  })
  return found
}

test('ISSUE-1548 a coordinator enters a medical date on the phone; a stale lock conflicts; a coach only reads', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(420_000)
  const club = await createClub(request, 'issue-1548')
  try {
    const family = await familyFor(request, club)
    const younger = family.younger.personId
    const elder = family.elder.personId
    const otherChild = family.other.child.personId
    // The guardian consents for both wards; the other family's child has no consent.
    await guardianMedicalConsent(request, family.guardian.token, younger, true)
    await guardianMedicalConsent(request, family.guardian.token, elder, true)

    const forbidden = forbiddenResponses(page)
    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })

    // --- The coordinator of the academy -----------------------------------------------------------------------------
    await signInBrowser(page, request, club, family.academyCoordinator.userId, family.academyCoordinator.email)
    await page.context().addCookies([{ name: 'locale', value: 'en', url: BASE_URL }])
    await page.goto(`/club/groups/${family.zaki}`)
    const chip = (personId: string) => page.locator(`[data-testid="club-group-medical"][data-person-id="${personId}"]`)
    const dateButton = (personId: string) =>
      page.locator(`[data-testid="club-group-medical-date"][data-person-id="${personId}"]`)
    await expect(chip(younger)).toHaveAttribute('data-medical-status', 'red')
    await expect(page.getByTestId('club-group-medical-hint')).toHaveText(
      uiText('groups.club.medical.hintCoordinator', { exact: true }),
    )
    await expect(dateButton(younger)).toBeVisible()

    // The date is required: an empty save lists the problem and marks the field.
    await dateButton(younger).click()
    const sheet = page.getByTestId('club-medical-date-sheet')
    await expect(sheet).toBeVisible()
    const input = sheet.getByTestId('club-medical-date-input')
    await expect(input).toBeEnabled()
    await expect(input).toHaveAttribute('aria-required', 'true')
    await sheet.getByTestId('club-medical-date-save').click()
    await expect(sheet.getByTestId('club-medical-date-problems')).toContainText(
      uiText('groups.club.medical.dateRequired'),
    )
    await expect(input).toHaveAttribute('aria-invalid', 'true')
    await expect(input).toBeFocused()
    await expectNoPageOverflow(page, 375)

    // Saved: the sheet closes, the chip turns green.
    await input.fill(calendarDate(200))
    await expect(sheet.getByTestId('club-medical-date-problems')).toHaveCount(0)
    await sheet.getByTestId('club-medical-date-save').click()
    await expect(sheet).toBeHidden()
    await expect(page.getByText(uiText('groups.club.medical.dateSaved', { exact: true }))).toBeVisible()
    await expect(chip(younger)).toHaveAttribute('data-medical-status', 'green')
    const afterSave = await medicalStatuses(request, club.adminToken, [younger])
    expect(afterSave.byId.get(younger)?.validUntil).toBe(calendarDate(200))

    // A stale lock: the administrator changes the elder's date while the sheet is open.
    await dateButton(elder).click()
    await expect(sheet.getByTestId('club-medical-date-input')).toBeEnabled()
    const meanwhile = await putMedical(
      request,
      club.adminToken,
      elder,
      calendarDate(30),
      await personVersion(request, club.adminToken, elder),
    )
    expect(meanwhile.status, JSON.stringify(meanwhile.body)).toBe(200)
    await sheet.getByTestId('club-medical-date-input').fill(calendarDate(300))
    await sheet.getByTestId('club-medical-date-save').click()
    await expect(page.getByTestId('record-conflict-banner')).toBeVisible()
    await expect(sheet).toBeHidden()
    expect((await medicalStatuses(request, club.adminToken, [elder])).byId.get(elder)?.validUntil).toBe(
      calendarDate(30),
    )

    // Without a `medical` consent the field is disabled and says why.
    await dateButton(otherChild).click()
    await expect(sheet.getByTestId('club-medical-date-hint')).toHaveText(
      uiText('groups.club.medical.needsConsent', { exact: true }),
    )
    await expect(sheet.getByTestId('club-medical-date-input')).toBeDisabled()
    await expect(sheet.getByTestId('club-medical-date-save')).toBeDisabled()

    // The sheet in both colour schemes (axe; the scan reloads the page, so the sheet opens again).
    const violations = await scanInColorSchemes(
      page,
      testInfo,
      '/club/groups/[id] medical date sheet',
      async () => {
        await dateButton(elder).click()
        await expect(page.getByTestId('club-medical-date-input')).toBeEnabled()
      },
      { platformBaseline: true },
    )
    expect(violations).toEqual({})
    await page.keyboard.press('Escape')

    // --- The coach of Żaki: chips and the hint, no button ---------------------------------------------------------
    await switchBrowserUser(page, request, club, family.coach.userId, family.coach.email)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/groups/${family.zaki}`)
    await expect(chip(younger)).toHaveAttribute('data-medical-status', 'green')
    await expect(page.getByTestId('club-group-medical-hint')).toHaveText(
      uiText('groups.club.medical.hintCoach', { exact: true }),
    )
    await expect(page.getByTestId('club-group-medical-date')).toHaveCount(0)
    await expectNoPageOverflow(page, 375)

    expect(forbidden).toEqual([])
  } finally {
    await club.cleanup()
  }
})
