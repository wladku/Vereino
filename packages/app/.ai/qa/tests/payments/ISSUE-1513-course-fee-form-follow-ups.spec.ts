import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { birthDateTurning, calendarDate, createClub, createPerson } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { createGuardianship } from '../_fixtures/people'
import { createFee, issueCourseCharges, periodFromNow } from '../_fixtures/payments'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1513 (follow-ups of the course fees QA on #1500): on the fee form, "Valid until" is marked required while the
// period is "Course" (and not for a monthly fee), an empty one is refused at that field before any request, and the
// amount hint names the course; the generation list names a course run by its fee and term, not by the month.
test.describe.configure({ timeout: 240_000 })

test('ISSUE-1513 the course fee form marks its term end required; a course run is named by its term', async ({
  page,
  request,
}) => {
  test.setTimeout(240_000)
  const club = await createClub(request, 'issue-1513')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const month = periodFromNow(1)
    const termStart = `${month}-15`
    const termEnd = `${periodFromNow(4)}-15`
    const pool = await createStructure(request, admin, 'sections', { name: 'Basen' })
    const swim = await createGroup(request, admin, { sectionId: pool, name: 'Pływanie', kind: 'class_group' })
    const parent = await createPerson(request, admin, {
      firstName: 'Anna',
      lastName: 'Nowak',
      birthDate: birthDateTurning(40),
    })
    const kid = await createPerson(request, admin, {
      firstName: 'Zosia',
      lastName: 'Nowak',
      birthDate: birthDateTurning(9),
    })
    await createGuardianship(request, admin, {
      guardianPersonId: parent,
      wardPersonId: kid,
      relation: 'parent',
      isPrimaryPayer: true,
      validFrom: today,
    })
    await addMembership(request, admin, { groupId: swim, personId: kid, role: 'participant', validFrom: today })
    const course = await createFee(request, admin, {
      name: 'Kurs pływania',
      groupId: swim,
      period: 'course',
      amount: 45000,
      dueDay: 1,
      sessionCount: 12,
      validFrom: termStart,
      validTo: termEnd,
    })
    const issued = await issueCourseCharges(request, admin, course)
    expect(issued.status, JSON.stringify(issued.body)).toBe(201)

    page.setDefaultTimeout(30_000)
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    club.adminToken = await getAuthToken(request, club.tenant.email, password)

    // The form: "Valid until" carries no required mark for a monthly fee, and one once the period is "Course".
    await page.goto('/backend/payments/fees/create')
    const validTo = page.locator('[data-crud-field-id="validTo"]')
    const amount = page.locator('[data-crud-field-id="amount"]')
    await expect(amount).toContainText(uiText('payments.fees.fields.amount.help'))
    await expect(validTo).toBeVisible()
    await expect(validTo.getByText('*', { exact: true })).toHaveCount(0)
    await page.locator('[data-crud-field-id="period"] [role="combobox"]').click()
    await page.getByRole('option', { name: uiText('payments.fees.period.course', { exact: true }) }).click()
    await expect(validTo.getByText('*', { exact: true })).toBeVisible()

    // An empty term end is refused at its field; nothing is created.
    await page.locator('[data-crud-field-id="name"] input').fill('Kurs bez końca')
    const groupOption = page.getByRole('option', { name: /^Pływanie/ })
    await expect(async () => {
      await page.keyboard.press('Escape')
      await page.locator('[data-crud-field-id="groupId"] [role="combobox"]').click()
      await expect(groupOption).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 30_000 })
    await groupOption.click()
    await amount.locator('input').fill('300')
    await page.locator('[data-crud-field-id="sessionCount"] input').fill('10')
    let posted = false
    page.on('request', (sent) => {
      if (sent.method() === 'POST' && sent.url().includes('/api/payments/fees')) posted = true
    })
    await page
      .getByRole('button', { name: uiText('payments.common.create', { exact: true }) })
      .first()
      .click()
    await expect(validTo).toContainText(uiText('ui.forms.errors.required'))
    await expect(page).toHaveURL(/\/backend\/payments\/fees\/create$/)
    expect(posted, 'no fee is posted without a term end').toBe(false)
    await expectNoPageOverflow(page, 375)

    // Back to a monthly fee: the mark goes away again.
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.locator('[data-crud-field-id="period"] [role="combobox"]').click()
    await page.getByRole('option', { name: uiText('payments.fees.period.monthly', { exact: true }) }).click()
    await expect(validTo.getByText('*', { exact: true })).toHaveCount(0)

    // The generation list names the course run by its fee and term, not by the month of its issue.
    await page.goto('/backend/payments/generations')
    const run = page.getByTestId('generation-course').first()
    await expect(run).toContainText(uiText('payments.generations.course', { params: { name: 'Kurs pływania' } }))
    await expect(run).not.toContainText(`(${calendarDate().slice(0, 7)})`)
    await expect(run).toContainText(termEnd.slice(0, 4))
    await expectNoPageOverflow(page, 375)
  } finally {
    await club.cleanup()
  }
})
