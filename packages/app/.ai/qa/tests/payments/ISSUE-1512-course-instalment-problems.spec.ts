import { expect, test } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { getAuthToken } from '../_fixtures/auth'
import { prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { createGroup } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { createFee, periodFromNow } from '../_fixtures/payments'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1512 (follow-up of #1507, required-field rule #1331): the course fee form shows an instalment problem at the
// instalment that has it, not one sentence under the list. A course of 450.00 zł in three instalments of 150.00 zł,
// at 375 px in Polish: instalment 3 moved past the term end is named with the term's last day in the summary and
// under that instalment, its due date is marked invalid and has the focus; fixing it clears the mark. A price of
// 500.00 zł is shown at the sum line ("The instalments add up to 450.00 zł, but the price is 500.00 zł"). The page
// with the problems shown passes axe.
test.describe.configure({ timeout: 240_000 })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'

test('ISSUE-1512 course fee form shows each instalment problem at its instalment', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(240_000)
  const club = await createClub(request, 'issue-1512')
  try {
    let admin = club.adminToken
    const termStart = `${periodFromNow(1)}-15`
    const termEnd = addDays(termStart, 14 * 7)
    const instalments = [
      { dueOn: addDays(termStart, -1), amount: 15000 },
      { dueOn: addDays(termStart, 27), amount: 15000 },
      { dueOn: addDays(termStart, 55), amount: 15000 },
    ]
    const pool = await createStructure(request, admin, 'sections', { name: 'Basen' })
    const group = await createGroup(request, admin, {
      sectionId: pool,
      name: 'Pływanie — początkujący',
      kind: 'class_group',
    })
    const fee = await createFee(request, admin, {
      name: 'Pływanie — początkujący',
      groupId: group,
      period: 'course',
      amount: 45000,
      dueDay: 1,
      sessionCount: 15,
      validFrom: termStart,
      validTo: termEnd,
      instalments,
    })

    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    admin = await getAuthToken(request, club.tenant.email, password)
    expect((await updateClubSettings(request, admin, { defaultLocale: 'pl' })).status).toBe(200)
    await page.context().addCookies([{ name: 'locale', value: 'pl', url: BASE_URL }])
    await page.setViewportSize({ width: 375, height: 812 })

    await page.goto(`/backend/payments/fees/${fee}/edit`)
    await expect(page.locator('html')).toHaveAttribute('lang', 'pl')
    const rows = page.getByTestId('course-instalment-row')
    await expect(rows).toHaveCount(3)
    const save = page.getByRole('button', { name: uiText('payments.common.save', { exact: true }) }).first()
    const summary = page.getByTestId('course-instalments-problems')

    // Instalment 3 after the term end: named at instalment 3, marked, focused.
    const thirdDue = rows.nth(2).getByTestId('course-instalment-due-on')
    await thirdDue.fill(addDays(termEnd, 7))
    await save.click()
    const afterTerm = uiText('payments.course.problems.afterTerm', { params: { index: 3 } })
    await expect(summary).toContainText(afterTerm)
    await expect(rows.nth(2).getByTestId('course-instalment-error')).toContainText(afterTerm)
    await expect(rows.nth(0).getByTestId('course-instalment-error')).toHaveCount(0)
    await expect(thirdDue).toHaveAttribute('aria-invalid', 'true')
    await expect(thirdDue).toBeFocused()
    expect(await scanBlockingViolations(page, testInfo, {}), 'axe with the problems shown').toEqual([])

    // Fixed: the mark and the summary clear while typing, before another save.
    await thirdDue.fill(instalments[2].dueOn)
    await expect(rows.nth(2).getByTestId('course-instalment-error')).toHaveCount(0)
    await expect(thirdDue).not.toHaveAttribute('aria-invalid', 'true')
    await expect(summary).toHaveCount(0)

    // A price of 500.00 zł with 3 × 150.00 zł: shown at the sum line with both amounts.
    await page.locator('[data-crud-field-id="amount"] input').fill('500')
    await save.click()
    // The amounts are formatted by the locale (with a non-breaking space before "zł"), so they are matched as digits.
    const sum = uiText('payments.course.problems.sum')
    const sumError = page.getByTestId('course-instalments-sum-error')
    await expect(sumError).toContainText(sum)
    await expect(sumError).toContainText(/450,00.*500,00/)
    await expect(summary).toContainText(sum)
    await expect(page.getByTestId('course-instalment-error')).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`/backend/payments/fees/${fee}/edit$`))
  } finally {
    await club.cleanup()
  }
})
