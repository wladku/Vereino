import { expect, test } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { rentalPitch } from '../_fixtures/facilities'
import { signedInStaff } from '../_fixtures/groups'
import { getMe, putMe } from '../_fixtures/members'
import { firstTuesday, postSeries, readSeries, seriesBody, tuesdays } from '../_fixtures/rental-series'
import { uiText } from '../_fixtures/ui-text'

// Issue #1313 (owner decision 2026-12-08), season rentals spec TEST-SR09 (REQ-SR03, REQ-SR04, D-029 and its recorded
// exception): the administrator enters a season of three Tuesdays on Boisko A with billing details. Adam, the facility
// attendant of Boisko A, opens a date of it on his phone (375 px, Polish) at `/club/facility/rentals/<id>`: the page
// names the season and links to `/club/facility/rentals/series/<id>`, which shows the pattern, the dates and no billing
// details; a date opens its phone rental page; "Cancel from date" on the second date cancels the last two, free of
// charge. The English pass reads the series page. No console errors; axe finds nothing blocking; no page overflow.
test.describe.configure({ timeout: 420_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SR09 the attendant on the phone: series notice on a date, series page without billing, cancel from date', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-sr09-season-phone')
  try {
    const admin = club.adminToken
    const setup = await rentalPitch(request, club)
    const first = firstTuesday()
    const second = addDays(first, 7)
    const created = await postSeries(
      request,
      admin,
      seriesBody(tuesdays(setup.pitch, first, 3), {
        billingName: 'FC Example Amateurs sp. z o.o.',
        billingAddress: 'ul. Przykładowa 1, 00-001 Miasto',
        needsInvoice: true,
      }),
    )
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const seriesId = String(created.body?.id)
    const rentalIds = (created.body?.rentalIds ?? []).map(String)
    expect(rentalIds).toHaveLength(3)

    const attendant = await signedInStaff(request, club, {
      firstName: 'Adam',
      lastName: 'Gospodarz',
      role: 'facility_operator',
      placeId: setup.pitch,
    })
    // Signing in the browser sets a new password, so the attendant's API calls below use a fresh token.
    const password = await signInBrowser(page, request, club, attendant.userId, attendant.email)
    const token = await getAuthToken(request, attendant.email, password)
    const me = await getMe(request, token)
    const polish = await putMe(request, token, { preferredLocale: 'pl' }, me.body?.person.updatedAt)
    expect(polish.status, JSON.stringify(polish.body)).toBe(200)

    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })

    // The first date on the phone names its season (REQ-SR04) and links to the phone series page.
    await page.goto(`/club/facility/rentals/${rentalIds[0]}`)
    await expect(page.getByTestId('facilities-rental-record')).toBeVisible()
    await expect(page.getByTestId('facilities-rental-record-series')).toContainText(
      uiText('facilities.rentalSeries.record.card'),
    )
    // "Make a season series" stays in the panel (the D-029 exception of the spec).
    await expect(page.getByTestId('facilities-rental-record-make-series')).toHaveCount(0)
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])
    await page.getByTestId('facilities-rental-record-series-link').click()

    // The series page: the season's three dates, no billing details for the attendant.
    await expect(page).toHaveURL(new RegExp(`/club/facility/rentals/series/${seriesId}$`))
    await expect(page.getByTestId('facilities-series-record')).toBeVisible()
    await expect(page.getByTestId('facilities-series-status')).toHaveText(
      uiText('facilities.rentalSeries.status.active', { exact: true }),
    )
    await expect(page.getByTestId('facilities-series-dates').locator('li')).toHaveCount(3)
    await expect(page.getByTestId('facilities-series-billing')).toHaveCount(0)
    await expect(page.getByTestId('facilities-series-back')).toHaveAttribute('href', '/club/facility?tab=rentals')
    await expectNoPageOverflow(page, 375)
    expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])

    // A date opens its phone rental page, and back.
    await page.getByTestId(`facilities-series-rental-${rentalIds[1]}`).click()
    await expect(page).toHaveURL(new RegExp(`/club/facility/rentals/${rentalIds[1]}$`))
    await expect(page.getByTestId('facilities-rental-record-series')).toBeVisible()
    await page.getByTestId('facilities-rental-record-series-link').click()
    await expect(page).toHaveURL(new RegExp(`/club/facility/rentals/series/${seriesId}$`))

    // J-SR02 on the phone: "Cancel from date" on the second date cancels the last two, free of charge.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.getByTestId('facilities-series-cancel-from').click()
    const dialog = page.getByTestId('facilities-series-cancel-dialog')
    await expect(dialog).toBeVisible()
    await page.getByTestId('facilities-series-cancel-date').fill(second)
    await expect(page.getByTestId('facilities-series-cancel-preview')).toContainText('2')
    await page.getByTestId('facilities-series-cancel-confirm').click()
    await expect(dialog).toBeHidden()
    const after = await readSeries(request, admin, seriesId)
    expect(after.status, JSON.stringify(after.body)).toBe(200)
    expect(after.body?.dates?.map((date) => date.status)).toEqual(['requested', 'cancelled_free', 'cancelled_free'])
    await expect(page.getByTestId(`facilities-series-rental-${rentalIds[2]}`)).toContainText(
      uiText('facilities.rentals.status.cancelled_free'),
    )

    // English: the series page reads in English and reflows at 375 px.
    await page.context().addCookies([{ name: 'locale', value: 'en', url: new URL(page.url()).origin }])
    const english = await putMe(
      request,
      token,
      { preferredLocale: 'en' },
      (await getMe(request, token)).body?.person.updatedAt,
    )
    expect(english.status, JSON.stringify(english.body)).toBe(200)
    await page.reload()
    await expect(page.getByTestId('facilities-series-record')).toContainText(
      uiText('facilities.rentalSeries.record.title', { params: { renter: 'FC Example Amateurs' } }),
    )
    await expectNoPageOverflow(page, 375)

    expect(consoleErrors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
