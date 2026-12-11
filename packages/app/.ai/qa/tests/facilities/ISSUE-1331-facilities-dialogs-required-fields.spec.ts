import { expect, test, type Locator, type Page } from '@playwright/test'
import { addDays, nextWeekday, zoneInstant } from '../_fixtures/activities'
import { signInBrowserContext } from '../_fixtures/auth'
import { prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { calendarDate, createClub } from '../_fixtures/club'
import { phoneRental, postRental, rentalPitch } from '../_fixtures/facilities'
import { postMaintenance } from '../_fixtures/maintenance'
import { uiText } from '../_fixtures/ui-text'

// Issue #1331, step 2: the rule of the season rental form (step 1) in the other facilities forms, on a phone (375 px,
// Polish). "New rental" (the slot dialog without a preset), "Move" of a rental, "Plan maintenance", "Mark done" of a
// maintenance task and a general booking from the day axis: each required field carries `aria-required`, the dialog
// says once what the star means, and a save with missing or wrong input lists the problems at the top, marks each
// field (`aria-invalid`, the message under it through `aria-describedby`) and focuses the first one; a filled field
// loses its mark at once. The group kind of the slot dialog is covered by TEST-R04. No console errors; axe finds
// nothing blocking with the marks shown.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

async function setLocale(page: Page, locale: 'pl' | 'en') {
  await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The field is invalid, and its message (the text of `key`) is shown and named by the field's `aria-describedby`. */
async function expectMarked(field: Locator, message: Locator, key: string) {
  await expect(message).toHaveText(uiText(key, { exact: true }))
  const id = String(await message.getAttribute('id'))
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(field).toHaveAttribute('aria-describedby', new RegExp(`(^| )${escapeRegExp(id)}( |$)`))
}

/** The field the summary's first link points to has the focus. */
async function expectFirstProblemFocused(page: Page, summary: Locator) {
  const href = String(await summary.getByRole('link').first().getAttribute('href'))
  await expect(page.locator(`[id="${href.slice(1)}"]`)).toBeFocused()
}

test('ISSUE-1331 facilities dialogs: required marks, field errors and focus on the first missing field', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1331-facilities-dialogs')
  try {
    const admin = club.adminToken
    const setup = await rentalPitch(request, club)
    const later = nextWeekday(addDays(calendarDate(), 7), 'WE')
    const thursday = nextWeekday(addDays(calendarDate(), 7), 'TH')
    const rental = await postRental(
      request,
      admin,
      phoneRental(setup.pitch, setup.neighbours, zoneInstant(later, '08:00')),
    )
    expect(rental.status, JSON.stringify(rental.body)).toBe(201)
    const task = await postMaintenance(request, admin, {
      placeId: setup.pitch,
      kind: 'inspection',
      scheduleType: 'one_off',
      dueDate: addDays(calendarDate(), 3),
    })
    expect(task.status, JSON.stringify(task.body)).toBe(201)

    await signInBrowserContext(page.request, club.tenant.email, club.tenant.password)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    await prepareForAccessibilityScan(page)
    await page.goto('/backend/facilities/rentals')
    await setLocale(page, 'pl')
    await page.setViewportSize({ width: 375, height: 812 })

    // "New rental": the place, the date, the start, the renter and the category are required.
    await page.goto('/backend/facilities/rentals')
    await page.getByTestId('facilities-rentals-create').click()
    const slot = page.getByTestId('facilities-slot-dialog')
    await expect(slot).toBeVisible()
    await expect(slot.locator('[data-required-note]')).toHaveCount(1)
    await expect(slot.locator('[data-required-note]')).toHaveText(uiText('foundation.forms.requiredNote'))
    const date = slot.getByTestId('facilities-rental-date')
    const start = slot.getByTestId('facilities-slot-start')
    const category = slot.getByTestId('facilities-rental-category')
    for (const field of [slot.getByTestId('facilities-rental-place'), date, start, category]) {
      await expect(field).toHaveAttribute('aria-required', 'true')
    }
    await date.fill('')
    await slot.getByTestId('facilities-slot-submit').click()
    const slotSummary = slot.getByTestId('facilities-slot-problems')
    await expect(slotSummary).toBeVisible()
    await expectFirstProblemFocused(page, slotSummary)
    await expectMarked(date, slot.getByTestId('facilities-slot-date-error'), 'facilities.rentals.required.date')
    await expectMarked(start, slot.getByTestId('facilities-slot-start-error'), 'facilities.rentals.required.time')
    await expect(slot.getByTestId('facilities-rental-renter-error')).toHaveText(
      uiText('facilities.rentals.errors.required.renter', { exact: true }),
    )
    await expectMarked(
      category,
      slot.getByTestId('facilities-rental-category-error'),
      'facilities.rentals.errors.required.category',
    )
    await expect(slot.getByTestId('facilities-slot-problem')).toHaveCount(0)
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])
    // A summary link moves the focus to its field; the renter picker passes it to its first control.
    await slotSummary
      .getByRole('link', { name: uiText('facilities.rentals.errors.required.renter', { exact: true }) })
      .click()
    await expect(slot.getByTestId('facilities-rental-renter-search').locator(':focus')).toHaveCount(1)
    const slotLinks = await slotSummary.getByRole('link').count()
    await date.fill(later)
    await expect(date).not.toHaveAttribute('aria-invalid', 'true')
    await expect(slot.getByTestId('facilities-slot-date-error')).toHaveCount(0)
    await expect(slotSummary.getByRole('link')).toHaveCount(slotLinks - 1)
    await page.keyboard.press('Escape')
    await expect(slot).toBeHidden()

    // "Move": an emptied date and start time are marked, the date takes the focus.
    await page.setViewportSize({ width: 1280, height: 800 })
    await page
      .getByTestId(`facilities-rental-actions-${String(rental.body?.id)}`)
      .getByRole('button')
      .click()
    await page.getByRole('menuitem', { name: uiText('facilities.rentals.actions.move', { exact: true }) }).click()
    const move = page.getByTestId('facilities-rental-move-dialog')
    await expect(move).toBeVisible()
    await page.setViewportSize({ width: 375, height: 812 })
    await expect(move.locator('[data-required-note]')).toHaveCount(1)
    const moveDate = move.getByTestId('facilities-rental-move-date')
    const moveTime = move.getByTestId('facilities-rental-move-time')
    for (const field of [move.getByTestId('facilities-rental-move-place'), moveDate, moveTime]) {
      await expect(field).toHaveAttribute('aria-required', 'true')
    }
    await moveDate.fill('')
    await moveTime.fill('')
    await move.getByTestId('facilities-rental-move-save').click()
    const moveSummary = move.getByTestId('facilities-rental-move-problems')
    await expect(moveSummary.getByRole('link')).toHaveCount(2)
    await expect(moveDate).toBeFocused()
    await expectMarked(
      moveDate,
      move.getByTestId('facilities-rental-move-date-error'),
      'facilities.rentals.required.date',
    )
    await expectMarked(
      moveTime,
      move.getByTestId('facilities-rental-move-time-error'),
      'facilities.rentals.required.time',
    )
    await expect(move.getByTestId('facilities-rental-move-problem')).toHaveCount(0)
    await moveTime.fill('09:00')
    await expect(moveTime).not.toHaveAttribute('aria-invalid', 'true')
    await expect(moveSummary.getByRole('link')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(move).toBeHidden()

    // "Plan maintenance": the kind and the window are required; the first missing field takes the focus.
    await page.goto('/backend/facilities/maintenance')
    await page.getByTestId('facilities-maintenance-create').click()
    const plan = page.getByTestId('facilities-maintenance-dialog')
    await expect(plan).toBeVisible()
    await expect(plan.locator('[data-required-note]')).toHaveCount(1)
    const kind = plan.getByTestId('facilities-maintenance-dialog-kind')
    const windowStart = plan.getByTestId('facilities-maintenance-dialog-start')
    const windowEnd = plan.getByTestId('facilities-maintenance-dialog-end')
    for (const field of [kind, windowStart, windowEnd]) await expect(field).toHaveAttribute('aria-required', 'true')
    await plan.getByTestId('facilities-maintenance-dialog-save').click()
    const planSummary = plan.getByTestId('facilities-maintenance-dialog-problems')
    await expect(planSummary).toBeVisible()
    await expectFirstProblemFocused(page, planSummary)
    await expectMarked(
      kind,
      plan.getByTestId('facilities-maintenance-dialog-kind-error'),
      'facilities.maintenance.required.kind',
    )
    await expectMarked(
      windowStart,
      plan.getByTestId('facilities-maintenance-dialog-startsAt-error'),
      'facilities.maintenance.required.startsAt',
    )
    await expectMarked(
      windowEnd,
      plan.getByTestId('facilities-maintenance-dialog-endsAt-error'),
      'facilities.maintenance.required.endsAt',
    )
    await expect(plan.getByTestId('facilities-maintenance-dialog-problem')).toHaveCount(0)
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])
    await kind.click()
    await page.getByRole('option', { name: uiText('facilities.maintenance.kinds.brushing', { exact: true }) }).click()
    await expect(kind).not.toHaveAttribute('aria-invalid', 'true')
    await expect(plan.getByTestId('facilities-maintenance-dialog-kind-error')).toHaveCount(0)
    // An end before the start is marked at the end.
    await windowStart.fill(`${later}T10:00`)
    await windowEnd.fill(`${later}T08:00`)
    await expectMarked(
      windowEnd,
      plan.getByTestId('facilities-maintenance-dialog-endsAt-error'),
      'facilities.errors.maintenance_window_invalid',
    )
    await plan.getByTestId('facilities-maintenance-dialog-save').click()
    await expect(windowEnd).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(plan).toBeHidden()

    // "Mark done": an emptied date and a wrong cost, the date focused.
    await page.setViewportSize({ width: 1280, height: 800 })
    await page
      .getByTestId(`facilities-maintenance-actions-${String(task.body?.id)}`)
      .getByRole('button')
      .click()
    await page
      .getByRole('menuitem', { name: uiText('facilities.maintenance.actions.complete', { exact: true }) })
      .click()
    const complete = page.getByTestId('facilities-maintenance-complete-dialog')
    await expect(complete).toBeVisible()
    await page.setViewportSize({ width: 375, height: 812 })
    await expect(complete.locator('[data-required-note]')).toHaveCount(1)
    const doneAt = complete.getByTestId('facilities-maintenance-complete-done-at')
    const cost = complete.getByTestId('facilities-maintenance-complete-cost')
    await expect(doneAt).toHaveAttribute('aria-required', 'true')
    await doneAt.fill('')
    await cost.fill('abc')
    await complete.getByTestId('facilities-maintenance-complete-save').click()
    await expect(complete.getByTestId('facilities-maintenance-complete-problems').getByRole('link')).toHaveCount(2)
    await expect(doneAt).toBeFocused()
    await expectMarked(
      doneAt,
      complete.getByTestId('facilities-maintenance-complete-doneAt-error'),
      'facilities.maintenance.required.doneAt',
    )
    await expectMarked(
      cost,
      complete.getByTestId('facilities-maintenance-complete-cost-error'),
      'facilities.maintenance.errors.cost',
    )
    await cost.fill('')
    await expect(cost).not.toHaveAttribute('aria-invalid', 'true')
    await expect(complete.getByTestId('facilities-maintenance-complete-cost-error')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(complete).toBeHidden()

    // A general booking from a free hour: an emptied end and no purpose, the end focused.
    await page.goto(`/backend/facilities/calendar?place=${setup.pitch}&range=day&date=${thursday}`)
    await page.locator('[data-testid^="facilities-axis-hour-"]').first().click()
    await expect(slot).toBeVisible()
    await slot.getByTestId('facilities-slot-kind').click()
    await page.getByRole('option', { name: uiText('facilities.slot.kind.general', { exact: true }) }).click()
    const end = slot.getByTestId('facilities-slot-end')
    const purpose = slot.getByTestId('facilities-slot-purpose')
    await expect(end).toHaveAttribute('aria-required', 'true')
    await expect(purpose).toHaveAttribute('aria-required', 'true')
    await end.fill('')
    await slot.getByTestId('facilities-slot-submit').click()
    await expect(end).toBeFocused()
    await expectMarked(end, slot.getByTestId('facilities-slot-end-error'), 'facilities.slot.required.end')
    await expectMarked(purpose, slot.getByTestId('facilities-slot-purpose-error'), 'facilities.slot.errors.purpose')
    await purpose.fill('Zebranie zarządu')
    await expect(purpose).not.toHaveAttribute('aria-invalid', 'true')
    await expect(slot.getByTestId('facilities-slot-purpose-error')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(slot).toBeHidden()

    expect(consoleErrors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
