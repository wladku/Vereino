import { expect, test, type Page } from '@playwright/test'
import { addDays, zoneInstant } from '../_fixtures/activities'
import { signInBrowserContext } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import {
  calendarDateText,
  phoneRental,
  postClosure,
  postRental,
  rentalPitch,
  shortDayText,
} from '../_fixtures/facilities'
import { firstTuesday, listSeries } from '../_fixtures/rental-series'
import { uiText } from '../_fixtures/ui-text'

// Issue #1243, season rentals spec phase 1, TEST-SR07 (REQ-SR01–REQ-SR04, J-SR01, J-SR02, D-029): the administrator
// enters a season on a phone (375 px, Polish): B-24's Series tab is empty, "New season rental" opens the form, the
// weekday chip is a toggle, the collapsed "Invoice details" take the renter's billing details (REQ-SR06, shown again
// on the series page), "Check dates" lists every date with its issue as text, "Save season" waits until the
// blocked date is skipped; a date booked in the meantime answers 409, the form checks again and keeps the input; the
// saved series opens its page, and "Cancel from date" cancels the rest after saying how many dates are free. The
// English pass reads the list: cards at 375 px (#1309), the table from `md`. No console errors besides the expected 409; axe finds nothing blocking.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

async function setLocale(page: Page, locale: 'pl' | 'en') {
  await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
}

test('TEST-SR07 season rental on a phone: form, check, 409 re-check, save, series page, cancel from date', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-sr07-season-ui')
  try {
    const admin = club.adminToken
    const setup = await rentalPitch(request, club)
    const first = firstTuesday()
    const closed = addDays(first, 7)
    const later = addDays(first, 14)
    const closure = await postClosure(request, admin, {
      placeId: setup.pitch,
      startsAt: zoneInstant(closed, '00:00'),
      endsAt: zoneInstant(addDays(closed, 1), '00:00'),
      reason: 'snow',
    })
    expect(closure.status, JSON.stringify(closure.body)).toBe(201)

    await signInBrowserContext(page.request, club.tenant.email, club.tenant.password)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/backend/facilities/rentals')
    await setLocale(page, 'pl')

    // J-SR01: the Series tab is empty; "New season rental" opens the form.
    await page.goto('/backend/facilities/rentals?status=series')
    await expect(page.getByTestId('facilities-series-empty')).toBeVisible()
    await page.getByTestId('facilities-rentals-create-series').first().click()
    await expect(page).toHaveURL(/\/backend\/facilities\/rentals\/series\/create/)
    const form = page.getByTestId('facilities-series-form')
    await expect(form).toBeVisible()
    await expect(page.getByTestId('facilities-series-preview-empty')).toBeVisible()

    await page.getByTestId('facilities-series-place').click()
    await page.getByRole('option', { name: 'Boisko A' }).click()
    await page.getByTestId('facilities-series-renter-mode').click()
    await page.getByTestId('facilities-series-renter-name').fill('FC Example Amateurs')
    await page.getByTestId('facilities-series-category').click()
    await page
      .getByRole('option', { name: uiText('facilities.rates.category.external_commercial', { exact: true }) })
      .click()
    const tuesday = page.getByTestId('facilities-series-weekday-2')
    await expect(tuesday).toHaveAttribute('aria-pressed', 'false')
    await tuesday.click()
    await expect(tuesday).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('facilities-series-start-time').fill('19:30')
    await page.getByTestId('facilities-series-starts-on').fill(first)
    await page.getByTestId('facilities-series-ends-on').fill(addDays(first, 21))
    await page.getByTestId('facilities-series-contact-phone').fill('600 000 009')
    // The collapsed "Invoice details" section (REQ-SR06): every date copies what is typed here.
    await page.getByTestId('facilities-series-billing').locator('summary').click()
    await page.getByTestId('facilities-series-billing-name').fill('FC Example Amateurs sp. z o.o.')
    await page.getByTestId('facilities-series-billing-address').fill('ul. Boiskowa 3, 00-003 Warszawa')
    await page.getByTestId('facilities-series-billing-needs-invoice').click()
    await page.getByTestId('facilities-series-check').click()

    // Four dates: the closed one says why, as text; saving waits for the skip.
    await expect(page.getByTestId('facilities-series-summary')).toBeVisible()
    await expect(page.getByTestId('facilities-series-summary')).toBeFocused()
    await expect(page.getByTestId(`facilities-series-issue-${closed}-place_closed`)).toContainText(
      uiText('facilities.errors.place_closed'),
    )
    const save = page.getByTestId('facilities-series-save')
    await expect(save).toBeDisabled()
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])
    await page.getByTestId('facilities-series-skip').click()
    await expect(save).toBeEnabled()

    // Another staff member books the third Tuesday meanwhile: 409, the form checks again and keeps the input.
    const between = await postRental(
      request,
      admin,
      phoneRental(setup.pitch, setup.neighbours, zoneInstant(later, '20:00')),
    )
    expect(between.status, JSON.stringify(between.body)).toBe(201)
    await save.click()
    // The conflict names the taken date for the reader's locale (#1310).
    const lang = (await page.locator('html').getAttribute('lang')) ?? 'en'
    await expect(page.getByTestId('facilities-series-problem')).toContainText(calendarDateText(later, lang))
    // The clash detail names the booked slot the same way, not in ISO (#1352): "Wynajem: wt., 22 gru 20:00–21:00".
    await expect(page.getByTestId(`facilities-series-issue-${later}-rental_conflict`)).toContainText(
      `${shortDayText(later, lang)} 20:00–`,
    )
    await expect(page.getByTestId(`facilities-series-issue-${later}-rental_conflict`)).not.toContainText(later)
    await expect(page.getByTestId('facilities-series-renter-name')).toHaveValue('FC Example Amateurs')
    await expect(save).toBeDisabled()
    await page.getByTestId('facilities-series-skip').click()
    await save.click()

    // The series page: active, two dates, the total.
    await expect(page).toHaveURL(/\/backend\/facilities\/rentals\/series\/[0-9a-f-]{36}$/)
    await expect(page.getByTestId('facilities-series-status')).toHaveText(
      uiText('facilities.rentalSeries.status.active', { exact: true }),
    )
    await expect(page.getByTestId('facilities-series-dates').locator('li')).toHaveCount(2)
    await expect(page.getByTestId('facilities-series-total')).toContainText('500')
    await expect(page.getByTestId('facilities-series-billing')).toContainText('FC Example Amateurs sp. z o.o.')
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])

    // J-SR02: "Cancel from date" from the first date: both dates, free of charge.
    await page.getByTestId('facilities-series-cancel-from').click()
    const dialog = page.getByTestId('facilities-series-cancel-dialog')
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId('facilities-series-cancel-confirm')).toBeDisabled()
    await page.getByTestId('facilities-series-cancel-date').fill(first)
    await expect(page.getByTestId('facilities-series-cancel-preview')).toContainText('2')
    await page.getByTestId('facilities-series-cancel-confirm').click()
    await expect(dialog).toBeHidden()
    await expect(page.getByTestId('facilities-series-status')).toHaveText(
      uiText('facilities.rentalSeries.status.cancelled', { exact: true }),
    )
    await expect(page.getByTestId('facilities-series-cancel-from')).toHaveCount(0)
    await expectNoPageOverflow(page, 375)

    // English: the list shows the series with its status, and the page reflows at 375 px.
    const series = await listSeries(request, admin)
    expect(series.body?.items).toHaveLength(1)
    await setLocale(page, 'en')
    await page.goto('/backend/facilities/rentals?status=series')
    // #1309: below `md` one card per series, every column readable without sideways scrolling.
    const card = page.getByTestId('facilities-series-card')
    await expect(card).toHaveCount(1)
    await expect(card).toBeVisible()
    await expect(card).toContainText('FC Example Amateurs')
    await expect(card).toContainText('Boisko A')
    // The period reads as a locale date with its weekday (#1310).
    await expect(card).toContainText(calendarDateText(first, 'en'))
    await expect(card).toContainText(uiText('facilities.rentalSeries.status.cancelled'))
    await expect(card).toContainText(uiText('facilities.rentalSeries.fields.datesLeft'))
    await expect(card.getByRole('link')).toHaveAttribute(
      'href',
      /\/backend\/facilities\/rentals\/series\/[0-9a-f-]{36}$/,
    )
    await expect(page.getByTestId('facilities-series-table')).toBeHidden()
    await expectNoPageOverflow(page, 375)
    const cardOverflow = await card.evaluate((element) => element.scrollWidth - element.clientWidth)
    expect(cardOverflow, 'the card does not scroll sideways').toBeLessThanOrEqual(0)
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])
    // From `md` the table is unchanged and the cards are gone.
    await page.setViewportSize({ width: 1280, height: 900 })
    await expect(page.getByTestId('facilities-series-table')).toBeVisible()
    await expect(page.getByTestId('facilities-series-table')).toContainText('FC Example Amateurs')
    await expect(page.getByTestId('facilities-series-table')).toContainText(
      uiText('facilities.rentalSeries.status.cancelled'),
    )
    await expect(card).toBeHidden()
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])

    // The one expected console line is the refused save's 409.
    expect(consoleErrors.filter((line) => !line.includes('409'))).toEqual([])
  } finally {
    await club.cleanup()
  }
})
