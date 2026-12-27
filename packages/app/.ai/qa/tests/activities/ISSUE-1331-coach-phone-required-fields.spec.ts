import { expect, test, type Locator, type Page } from '@playwright/test'
import { addDays, createEvent, zoneInstant } from '../_fixtures/activities'
import { familyFor } from '../_fixtures/attendance'
import { prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'

// Issue #1331, step 4: the rule of the season rental form (steps 1–3) in the coach's phone forms, on a phone (375 px,
// Polish): the new one-off event (`/club/events/new`) and the session edit (`/club/occurrences/[id]/edit`). Each
// required field shows the star and carries `aria-required`, the form says once what the star means, and a save with
// missing or wrong input lists the problems at the top — each naming its field — marks each field (`aria-invalid`, the
// message under it through `aria-describedby`) and focuses the first one; a filled field loses its mark at once, and
// the general refusal above the submit bar stays away. No console errors; axe finds nothing blocking with the marks
// shown. The same pass checks that the platform `CrudForm` (here "New external team" in the panel) shows its star, its
// Polish field error and its own focus (the error banner since 0.11.0) at 375 px, so the panel forms keep it as it is.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

async function phone(page: Page) {
  await prepareForAccessibilityScan(page)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.context().addCookies([{ name: 'locale', value: 'pl', url: BASE_URL }])
}

/** The field is required (`aria-required`) and its label shows the star. */
async function expectRequired(page: Page, field: Locator) {
  await expect(field).toHaveAttribute('aria-required', 'true')
  const id = String(await field.getAttribute('id'))
  await expect(page.locator(`label[for="${id}"] [data-required-mark]`)).toHaveCount(1)
}

/** The field is invalid, and its message (the text of `key`) is shown and named by the field's `aria-describedby`. */
async function expectMarked(page: Page, field: Locator, key: string) {
  const id = String(await field.getAttribute('id'))
  await expect(page.locator(`[id="${id}-error"]`)).toHaveText(uiText(key, { exact: true }))
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(field).toHaveAttribute('aria-describedby', new RegExp(`(^| )${escapeRegExp(`${id}-error`)}( |$)`))
}

function links(summary: Locator, keys: string[]) {
  return expect(summary.getByRole('link')).toHaveText(keys.map((key) => uiText(key, { exact: true })))
}

test('ISSUE-1331 coach phone forms and the panel CrudForm: required marks, field errors and focus on the first missing field', async ({
  page,
  browser,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1331-coach-phone')
  try {
    const family = await familyFor(request, club)
    const day = addDays(calendarDate(), 5)
    const created = await createEvent(request, club.adminToken, {
      groupId: family.zaki,
      type: 'other',
      name: 'Spotkanie Żaków',
      placeId: family.pitch,
      startsAt: zoneInstant(day, '17:00'),
      endsAt: zoneInstant(day, '18:30'),
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const occurrenceId = String(created.body?.occurrenceId)

    // --- The panel CrudForm keeps the platform's own marker, field error and focus (in Polish, at 375 px) ---
    const adminContext = await browser.newContext({ timezoneId: 'Europe/Warsaw' })
    try {
      const adminPage = await adminContext.newPage()
      adminPage.setDefaultTimeout(30_000)
      await phone(adminPage)
      await signInBrowser(adminPage, request, club, club.adminUserId, club.tenant.email)
      await adminPage.goto('/backend/groups/external-teams/create')
      const nameField = adminPage.locator('[data-crud-field-id="name"]')
      await expect(nameField.locator('label')).toContainText('*')
      await adminPage
        .getByRole('button', { name: uiText('groups.common.create', { exact: true }) })
        .first()
        .click()
      await expect(nameField).toContainText(uiText('ui.forms.errors.required'))
      // Open Mercato 0.11.0 moves the focus to the form's error banner after a refused save (`useRevealError`), not to
      // the field (#1930).
      await expect(adminPage.locator('[data-crud-form-error]')).toBeFocused()
    } finally {
      await adminContext.close()
    }

    page.setDefaultTimeout(30_000)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    await phone(page)
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)

    // --- The new one-off event: the group, the type, the name, the place, the day and both times are required ---
    await page.goto('/club/events/new')
    const form = page.getByTestId('club-event-form')
    await expect(form).toBeVisible()
    const group = page.getByTestId('club-event-group')
    const name = page.getByTestId('club-event-name')
    const place = page.getByTestId('club-event-place')
    const date = page.getByTestId('club-event-date')
    const start = page.getByTestId('club-event-start')
    const end = page.getByTestId('club-event-end')
    await expect(form.locator('[data-required-note]')).toHaveCount(1)
    await expect(form.locator('[data-required-note]')).toHaveText(uiText('foundation.forms.requiredNote'))
    for (const field of [group, name, place, date, start, end]) await expectRequired(page, field)
    await expect(form.getByRole('radiogroup').first()).toHaveAttribute('aria-required', 'true')
    await expect(page.getByTestId('club-event-gathering')).not.toHaveAttribute('aria-required', 'true')

    // Żaki is the coach's only group and the day is today, so the name, the place and both times are missing.
    await page.getByTestId('club-event-submit').click()
    const summary = page.getByTestId('club-event-problems')
    await expect(summary).toBeVisible()
    await links(summary, [
      'activities.club.event.required.name',
      'activities.club.event.required.placeId',
      'activities.club.event.required.startTime',
      'activities.club.event.required.endTime',
    ])
    await expectMarked(page, name, 'activities.club.event.required.name')
    await expectMarked(page, place, 'activities.club.event.required.placeId')
    await expectMarked(page, start, 'activities.club.event.required.startTime')
    await expectMarked(page, end, 'activities.club.event.required.endTime')
    await expect(page.getByTestId('club-event-problem')).toHaveCount(4)
    await expect(name).toBeFocused()
    await expect(page.getByTestId('club-event-error')).toHaveCount(0)
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])

    // A filled field loses its mark at once; a summary link moves the focus to its field.
    await name.fill('Turniej Żaków')
    await expect(name).not.toHaveAttribute('aria-invalid', 'true')
    await links(summary, [
      'activities.club.event.required.placeId',
      'activities.club.event.required.startTime',
      'activities.club.event.required.endTime',
    ])
    await summary.getByRole('link').nth(1).click()
    await expect(start).toBeFocused()
    await expect(page).toHaveURL(/\/club\/events\/new$/)

    // Another address: the venue's name and address are required instead of the place, and say so.
    await page.getByTestId('club-event-venue-mode-venue').click()
    const venueName = page.getByTestId('club-event-venue-name')
    const venueAddress = page.getByTestId('club-event-venue-address')
    for (const field of [venueName, venueAddress]) await expectRequired(page, field)
    await start.fill('14:00')
    await end.fill('09:00')
    await page.getByTestId('club-event-submit').click()
    await links(summary, [
      'activities.club.event.required.venueName',
      'activities.club.event.required.venueAddress',
      'activities.club.event.problems.endBeforeStart',
    ])
    await expectMarked(page, venueName, 'activities.club.event.required.venueName')
    await expectMarked(page, end, 'activities.club.event.problems.endBeforeStart')
    // The address keeps its help in the description next to its problem.
    await expect(venueAddress).toHaveAttribute('aria-describedby', /-venue-address-help /)
    await expect(venueName).toBeFocused()

    // --- The session edit: the day, both times and the place are required ---
    await page.goto(`/club/occurrences/${occurrenceId}/edit?as=coach`)
    const editForm = page.getByTestId('club-edit-form')
    await expect(editForm).toBeVisible()
    const editDate = page.getByTestId('club-edit-date')
    const editStart = page.getByTestId('club-edit-start')
    const editEnd = page.getByTestId('club-edit-end')
    const editPlace = page.getByTestId('club-edit-place')
    await expect(editStart).toHaveValue('17:00')
    await expect(editForm.locator('[data-required-note]')).toHaveCount(1)
    for (const field of [editDate, editStart, editEnd, editPlace]) await expectRequired(page, field)
    await expect(page.getByTestId('club-edit-gathering')).not.toHaveAttribute('aria-required', 'true')

    await editStart.fill('')
    await editEnd.fill('')
    await page.getByTestId('club-edit-submit').click()
    const editSummary = page.getByTestId('club-edit-problems')
    await links(editSummary, ['activities.club.event.required.startTime', 'activities.club.event.required.endTime'])
    await expectMarked(page, editStart, 'activities.club.event.required.startTime')
    await expectMarked(page, editEnd, 'activities.club.event.required.endTime')
    await expect(page.getByTestId('club-edit-problem')).toHaveCount(2)
    await expect(editStart).toBeFocused()
    await expect(page.getByTestId('club-edit-error')).toHaveCount(0)
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])

    await editStart.fill('18:00')
    await expect(editStart).not.toHaveAttribute('aria-invalid', 'true')
    await editEnd.fill('17:00')
    await page.getByTestId('club-edit-submit').click()
    await links(editSummary, ['activities.club.event.problems.endBeforeStart'])
    await expectMarked(page, editEnd, 'activities.club.event.problems.endBeforeStart')
    await expect(editEnd).toBeFocused()

    expect(consoleErrors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
