import { expect, test, type Locator, type Page } from '@playwright/test'
import { prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { createClub, uniqueSuffix } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { signedInStaff } from '../_fixtures/groups'
import { openEventWithSignup } from '../_fixtures/open-events'
import { uiText } from '../_fixtures/ui-text'

// Issue #1331, step 4: the rule of the season rental form (steps 1–3) in the organiser's "Add entry" sheet of an open
// tournament (`/club/open-events/[id]/entries`), on a phone (375 px, Polish). Each required field shows the star and
// carries `aria-required` (the agreement checkbox too), the sheet says once what the star means, and a save with
// missing or wrong input lists the problems at the top — each naming its field — marks each field (`aria-invalid`, the
// message under it through `aria-describedby`) and focuses the first one; a filled field loses its mark at once and a
// summary link moves the focus to its field. Nothing is sent. No console errors; axe finds nothing blocking.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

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

test('ISSUE-1331 add entry sheet: required marks, field errors and focus on the first missing field', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1331-add-entry')
  try {
    const section = await createStructure(request, club.adminToken, 'sections', {
      name: `Piłka 1331 ${uniqueSuffix()}`,
    })
    const coordinator = await signedInStaff(request, club, {
      firstName: 'Rafał',
      lastName: 'Koordynator',
      role: 'coordinator',
      sectionId: section,
    })
    const event = await openEventWithSignup(request, club, {
      slugPrefix: 'i1331',
      sectionId: section,
      token: coordinator.token,
      categories: [
        { name: 'Rocznik 2016', kind: 'team', birthYearFrom: 2016, birthYearTo: 2016, places: 4, feeStandard: 15000 },
      ],
    })

    page.setDefaultTimeout(30_000)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    const posts: string[] = []
    page.on('request', (sent) => {
      if (sent.method() === 'POST' && sent.url().includes('/api/open_events/')) posts.push(sent.url())
    })
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.context().addCookies([{ name: 'locale', value: 'pl', url: BASE_URL }])
    await signInBrowser(page, request, club, coordinator.userId, coordinator.email)

    await page.goto(`/club/open-events/${event.clubEventId}/entries`)
    await page.getByTestId('open-entries-add').click()
    const sheet = page.getByTestId('open-entry-add-sheet')
    await expect(sheet).toBeVisible()
    const field = (name: string) => sheet.locator(`[name="${name}"]`)
    const category = field('categoryId')
    const teamName = field('teamName')
    const clubName = field('clubName')
    const players = field('playersCount')
    const firstName = field('contactFirstName')
    const lastName = field('contactLastName')
    const email = field('email')
    const phone = field('phone')
    const agreed = field('agreedByPhone')
    await expect(sheet.locator('[data-required-note]')).toHaveCount(1)
    await expect(sheet.locator('[data-required-note]')).toHaveText(uiText('foundation.forms.requiredNote'))
    for (const control of [category, teamName, clubName, players, firstName, lastName, email, phone]) {
      await expectRequired(page, control)
    }
    await expect(agreed).toHaveAttribute('aria-required', 'true')
    await expect(field('note')).not.toHaveAttribute('aria-required', 'true')

    // The only category is chosen already (a team), so the team, the contact and the agreement are missing.
    await page.getByTestId('open-entry-add-submit').click()
    const summary = page.getByTestId('open-entry-add-problems')
    await expect(summary).toBeVisible()
    await expect(summary.getByRole('link')).toHaveText(
      [
        'open_events.entries.add.required.teamName',
        'open_events.entries.add.required.clubName',
        'open_events.entries.add.errors.playersCount',
        'open_events.entries.add.required.contactFirstName',
        'open_events.entries.add.required.contactLastName',
        'open_events.entries.add.errors.email',
        'open_events.entries.add.errors.phone',
        'open_events.entries.add.errors.agreedByPhone',
      ].map((key) => uiText(key, { exact: true })),
    )
    await expectMarked(page, teamName, 'open_events.entries.add.required.teamName')
    await expectMarked(page, players, 'open_events.entries.add.errors.playersCount')
    await expectMarked(page, firstName, 'open_events.entries.add.required.contactFirstName')
    await expectMarked(page, agreed, 'open_events.entries.add.errors.agreedByPhone')
    await expect(sheet.getByTestId('open-entry-add-field-problem')).toHaveCount(8)
    await expect(teamName).toBeFocused()
    await expect(page.getByTestId('open-entry-add-problem')).toHaveCount(0)
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])

    // A filled field loses its mark at once; a wrong value keeps its own message; a link moves the focus.
    await teamName.fill('Orły Przykładowo')
    await expect(teamName).not.toHaveAttribute('aria-invalid', 'true')
    await email.fill('nie-adres')
    await expectMarked(page, email, 'open_events.entries.add.errors.email')
    await summary.getByRole('link', { name: uiText('open_events.entries.add.errors.phone', { exact: true }) }).click()
    await expect(phone).toBeFocused()
    await expect(summary.getByRole('link')).toHaveCount(7)

    expect(posts).toEqual([])
    expect(consoleErrors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
