import { expect, test, type Page } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { signInBrowserContext } from '../_fixtures/auth'
import { prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { rentalPitch } from '../_fixtures/facilities'
import { firstTuesday } from '../_fixtures/rental-series'
import { uiText } from '../_fixtures/ui-text'

// Issue #1331, the reference form of the required-field rule: "New season rental" on a phone (375 px, Polish). Every
// required field shows `*` and `aria-required`, and the form says once what the star means. "Check dates" with an
// empty form lists the missing fields at the top as links, marks each field (`aria-invalid`, the message under it
// through `aria-describedby`) and focuses the first one; a filled field loses its mark at once; a last date before the
// first is marked at that field; a 422 that names a field (`rental_series_too_long` on `endsOn`) shows at the field
// and takes the focus. The English pass reads the note. No console errors besides the expected 422; axe finds nothing
// blocking with the marks shown.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

async function setLocale(page: Page, locale: 'pl' | 'en') {
  await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
}

/** The field's message: shown, and named by the field's `aria-describedby`. */
async function expectFieldError(page: Page, field: string, key: string) {
  const message = page.getByTestId(`facilities-series-${field}-error`)
  await expect(message).toHaveText(uiText(key, { exact: true }))
  return message.getAttribute('id')
}

test('ISSUE-1331 season rental form: required marks, field errors, focus on the first missing field', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1331-required-fields')
  try {
    await rentalPitch(request, club)
    await signInBrowserContext(page.request, club.tenant.email, club.tenant.password)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/backend/facilities/rentals')
    await setLocale(page, 'pl')
    await page.goto('/backend/facilities/rentals/series/create')
    const form = page.getByTestId('facilities-series-form')
    await expect(form).toBeVisible()

    // The marks: one note per form, a star on each required field, `aria-required` on its control.
    await expect(form.locator('[data-required-note]')).toHaveCount(1)
    await expect(form.locator('[data-required-note]')).toHaveText(uiText('foundation.forms.requiredNote'))
    await expect(form.locator('[data-required-mark]')).toHaveCount(7)
    const place = page.getByTestId('facilities-series-place')
    const category = page.getByTestId('facilities-series-category')
    const startTime = page.getByTestId('facilities-series-start-time')
    const startsOn = page.getByTestId('facilities-series-starts-on')
    const endsOn = page.getByTestId('facilities-series-ends-on')
    for (const field of [place, category, startTime, startsOn, endsOn]) {
      await expect(field).toHaveAttribute('aria-required', 'true')
      await expect(field).not.toHaveAttribute('aria-invalid', 'true')
    }
    await expect(page.getByTestId('facilities-series-problems')).toHaveCount(0)

    // An empty check: the summary lists all seven, each field is marked, the focus is on the first one.
    await page.getByTestId('facilities-series-check').click()
    const summary = page.getByTestId('facilities-series-problems')
    await expect(summary).toBeVisible()
    await expect(summary.getByRole('link')).toHaveCount(7)
    await expect(summary.getByRole('link').first()).toHaveText(
      uiText('facilities.rentalSeries.required.place', { exact: true }),
    )
    await expect(place).toBeFocused()
    await expect(place).toHaveAttribute('aria-invalid', 'true')
    const placeError = await expectFieldError(page, 'place', 'facilities.rentalSeries.required.place')
    await expect(place).toHaveAttribute('aria-describedby', new RegExp(placeError ?? 'missing'))
    await expectFieldError(page, 'renter', 'facilities.rentalSeries.required.renter')
    await expectFieldError(page, 'category', 'facilities.rentalSeries.required.category')
    await expectFieldError(page, 'weekdays', 'facilities.rentalSeries.required.weekdays')
    await expectFieldError(page, 'time', 'facilities.rentalSeries.required.startTime')
    await expectFieldError(page, 'from', 'facilities.rentalSeries.required.startsOn')
    await expectFieldError(page, 'to', 'facilities.rentalSeries.required.endsOn')
    await expect(page.getByTestId('facilities-series-problem')).toHaveCount(0)
    await expect(page.getByTestId('facilities-series-preview-empty')).toBeVisible()
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])

    // A summary link moves the focus to its field (a group passes it to its first control).
    await summary
      .getByRole('link', { name: uiText('facilities.rentalSeries.required.weekdays', { exact: true }) })
      .click()
    await expect(page.getByTestId('facilities-series-weekday-1')).toBeFocused()

    // A filled field loses its mark at once; the rest stay.
    await place.click()
    await page.getByRole('option', { name: 'Boisko A' }).click()
    await expect(place).not.toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByTestId('facilities-series-place-error')).toHaveCount(0)
    await expect(summary.getByRole('link')).toHaveCount(6)

    // The renter typed in, the category, a Tuesday, the time and a last date before the first.
    const first = firstTuesday()
    await page.getByTestId('facilities-series-renter-mode').click()
    const renterName = page.getByTestId('facilities-series-renter-name')
    await expect(renterName).toHaveAttribute('aria-required', 'true')
    await expect(renterName).toHaveAttribute('aria-invalid', 'true')
    await renterName.fill('FC Example Amateurs')
    await expect(renterName).not.toHaveAttribute('aria-invalid', 'true')
    await category.click()
    await page
      .getByRole('option', { name: uiText('facilities.rates.category.external_commercial', { exact: true }) })
      .click()
    await page.getByTestId('facilities-series-weekday-2').click()
    await startTime.fill('19:30')
    await startsOn.fill(first)
    await endsOn.fill(addDays(first, -7))
    await expect(summary.getByRole('link')).toHaveCount(1)
    await page.getByTestId('facilities-series-check').click()
    await expect(endsOn).toBeFocused()
    await expect(endsOn).toHaveAttribute('aria-invalid', 'true')
    await expectFieldError(page, 'to', 'facilities.rentalSeries.required.endsBeforeStart')

    // A season over 300 days: the route answers 422 on `endsOn`, shown at that field, which takes the focus.
    await endsOn.fill(addDays(first, 400))
    await expect(summary).toHaveCount(0)
    await page.getByTestId('facilities-series-check').click()
    await expect(endsOn).toHaveAttribute('aria-invalid', 'true')
    await expect(endsOn).toBeFocused()
    await expectFieldError(page, 'to', 'facilities.errors.rental_series_too_long')
    await expect(page.getByTestId('facilities-series-problems')).toBeVisible()

    // Fixed: the check runs and the marks are gone.
    await endsOn.fill(addDays(first, 21))
    await expect(endsOn).not.toHaveAttribute('aria-invalid', 'true')
    await page.getByTestId('facilities-series-check').click()
    await expect(page.getByTestId('facilities-series-summary')).toBeFocused()
    await expect(page.getByTestId('facilities-series-problems')).toHaveCount(0)

    // English: the note and the messages come from the English catalog.
    await setLocale(page, 'en')
    // The filled form asks before leaving.
    page.on('dialog', (dialog) => void dialog.accept())
    await page.reload()
    await expect(page.getByTestId('facilities-series-form').locator('[data-required-note]')).toHaveText(
      uiText('foundation.forms.requiredNote'),
    )
    await page.getByTestId('facilities-series-check').click()
    await expect(page.getByTestId('facilities-series-place')).toBeFocused()
    await expectFieldError(page, 'place', 'facilities.rentalSeries.required.place')

    // The one expected console line is the refused check's 422.
    expect(consoleErrors.filter((line) => !line.includes('422'))).toEqual([])
  } finally {
    await club.cleanup()
  }
})
