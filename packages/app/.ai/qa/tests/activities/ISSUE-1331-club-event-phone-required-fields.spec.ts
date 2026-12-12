import { expect, test, type Locator, type Page } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { clubEventId, examplePlaces } from '../_fixtures/club-events'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'

// Issue #1331, step 3: the rule of the season rental form (steps 1 and 2) in the phone forms of a club event and its
// part (`/club/club-events/new`, `/club/club-events/[id]/parts/new`), on a phone (375 px, Polish). Each required field
// shows the star and carries `aria-required`, the form says once what the star means, and a save with missing input
// lists the problems at the top — each naming its field — marks each field (`aria-invalid`, the message under it
// through `aria-describedby`) and focuses the first one; a filled field loses its mark at once, and the general
// refusal above the submit bar stays away. No console errors; axe finds nothing blocking with the marks shown.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The problem messages under the fields, in reading order. */
function fieldMessages(page: Page): Locator {
  return page.getByTestId('club-event-form-problem')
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
  const message = page.locator(`[id="${id}-error"]`)
  await expect(message).toHaveText(uiText(key, { exact: true }))
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(field).toHaveAttribute('aria-describedby', new RegExp(`(^| )${escapeRegExp(`${id}-error`)}( |$)`))
}

async function expectCleared(field: Locator) {
  await expect(field).not.toHaveAttribute('aria-invalid', 'true')
}

test('ISSUE-1331 club event phone forms: required marks, field errors and focus on the first missing field', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1331-club-event-phone')
  try {
    const family = await familyFor(request, club)
    const coordinator = family.academyCoordinator
    const { hall } = await examplePlaces(request, club)
    // Created before the browser sign-in, which ends the coordinator's API token.
    const eventId = await clubEventId(request, coordinator.token, {
      name: 'PRZYKŁAD CUP 2026',
      sectionId: family.academy,
      placeId: hall,
    })

    page.setDefaultTimeout(30_000)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.context().addCookies([{ name: 'locale', value: 'pl', url: BASE_URL }])
    await signInBrowser(page, request, club, coordinator.userId, coordinator.email)

    // --- The club event: the name, the section and the place are required ---
    await page.goto('/club/club-events/new')
    const form = page.getByTestId('club-event-member-form')
    await expect(form).toBeVisible()
    const name = page.getByTestId('club-event-member-name')
    const section = page.getByTestId('club-event-member-section')
    const place = page.getByTestId('club-event-member-place')
    await expect(form.locator('[data-required-note]')).toHaveCount(1)
    await expect(form.locator('[data-required-note]')).toHaveText(uiText('foundation.forms.requiredNote'))
    for (const field of [name, section, place]) await expectRequired(page, field)
    await expect(page.getByTestId('club-event-member-slug')).not.toHaveAttribute('aria-required', 'true')

    // The coordinator's only section is preselected, so the name and the place are missing.
    await page.getByTestId('club-event-form-submit').click()
    const summary = page.getByTestId('club-event-form-problems')
    await expect(summary).toBeVisible()
    await expect(summary.getByRole('link')).toHaveText([
      uiText('activities.club.event.required.name', { exact: true }),
      uiText('activities.club.event.required.placeId', { exact: true }),
    ])
    await expectMarked(page, name, 'activities.club.event.required.name')
    await expectMarked(page, place, 'activities.club.event.required.placeId')
    await expect(fieldMessages(page)).toHaveCount(2)
    await expect(name).toBeFocused()
    await expect(page.getByTestId('club-event-form-error')).toHaveCount(0)
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])

    // A filled field loses its mark at once; a summary link moves the focus to its field.
    await name.fill('Turniej Wiosenny')
    await expectCleared(name)
    await expect(summary.getByRole('link')).toHaveText([
      uiText('activities.club.event.required.placeId', { exact: true }),
    ])
    await summary.getByRole('link').first().click()
    await expect(place).toBeFocused()
    await expect(page).toHaveURL(/\/club\/club-events\/new$/)

    // --- A part: the title, the day, both times and the group are required (the type has a default) ---
    await page.goto(`/club/club-events/${eventId}/parts/new`)
    const partForm = page.getByTestId('club-event-part-member-form')
    await expect(partForm).toBeVisible()
    const title = page.getByTestId('club-event-part-member-title')
    const date = page.getByTestId('club-event-part-member-date')
    const start = page.getByTestId('club-event-part-member-start')
    const end = page.getByTestId('club-event-part-member-end')
    const group = page.getByTestId('club-event-part-member-group')
    const type = page.getByTestId('club-event-part-member-type')
    await expect(partForm.locator('[data-required-note]')).toHaveCount(1)
    for (const field of [title, date, start, end, group, type]) await expectRequired(page, field)
    await expect(page.getByTestId('club-event-part-member-category')).not.toHaveAttribute('aria-required', 'true')

    await page.getByTestId('club-event-form-submit').click()
    const partSummary = page.getByTestId('club-event-form-problems')
    await expect(partSummary.getByRole('link')).toHaveText([
      uiText('activities.club.event.required.title', { exact: true }),
      uiText('activities.club.event.required.date', { exact: true }),
      uiText('activities.club.event.required.startTime', { exact: true }),
      uiText('activities.club.event.required.endTime', { exact: true }),
      uiText('activities.club.event.required.groupId', { exact: true }),
    ])
    await expectMarked(page, title, 'activities.club.event.required.title')
    await expectMarked(page, date, 'activities.club.event.required.date')
    await expectMarked(page, start, 'activities.club.event.required.startTime')
    await expectMarked(page, end, 'activities.club.event.required.endTime')
    await expectMarked(page, group, 'activities.club.event.required.groupId')
    await expect(title).toBeFocused()
    await expect(page.getByTestId('club-event-form-error')).toHaveCount(0)
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])

    // A wrong value names its field: the end before the start.
    await title.fill('Turniej Żaków')
    await expectCleared(title)
    await start.fill('14:00')
    await end.fill('09:00')
    await page.getByTestId('club-event-form-submit').click()
    await expect(partSummary.getByRole('link')).toHaveText([
      uiText('activities.club.event.required.date', { exact: true }),
      uiText('activities.club.event.problems.endBeforeStart', { exact: true }),
      uiText('activities.club.event.required.groupId', { exact: true }),
    ])
    await expectMarked(page, end, 'activities.club.event.problems.endBeforeStart')
    await expect(date).toBeFocused()

    expect(consoleErrors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
