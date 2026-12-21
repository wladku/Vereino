import { expect, test } from '@playwright/test'
import { signInBrowserContext } from '../_fixtures/auth'
import { prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { uiText } from '../_fixtures/ui-text'

// #1803 (first-use clarity, pilot test 30.11–05.12): the place form keeps the coordinates in "Pin on the map
// (optional)", collapsed for a new place, with one line saying the address is enough; a club administrator without a
// coach or coordinator grant reads on Today and in the calendar that those views show only their own sessions, with a
// link to the club's sessions list in the panel. The attendance filter's hint is checked in TEST-O01.
test.describe.configure({ timeout: 300_000 })

test('ISSUE-1803 optional map pin on the place form and the no-group notice on Today and the calendar', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-1803')
  try {
    page.setDefaultTimeout(30_000)
    await signInBrowserContext(page.request, club.tenant.email, club.tenant.password)
    await prepareForAccessibilityScan(page)

    // The place form: the pin section starts collapsed; opening it shows the hint and both coordinates.
    await page.goto('/backend/club/places/create')
    const pin = page.getByTestId('place-map-pin')
    await expect(pin).toBeVisible()
    await expect(pin).not.toHaveAttribute('open', '')
    await expect(page.getByTestId('place-geoLat')).toBeHidden()
    await pin.getByText(uiText('club_core.places.mapPin.title', { exact: true })).click()
    await expect(pin).toContainText(uiText('club_core.places.mapPin.help'))
    await expect(page.getByLabel(uiText('club_core.places.fields.geoLat', { exact: true }))).toBeVisible()
    await page.getByTestId('place-geoLat').fill('52.2297')
    await page.getByTestId('place-geoLng').fill('21.0122')
    await page.screenshot({ path: testInfo.outputPath('1803-place-map-pin.png'), fullPage: true })

    // A saved place with coordinates opens the section, so the stored values stay in sight.
    await page.locator('[data-crud-field-id="name"] input').fill('Orlik 1803')
    await page
      .getByRole('button', { name: uiText('club_core.common.create', { exact: true }) })
      .first()
      .click()
    await expect(page).toHaveURL(/\/backend\/club\/places$/)
    const places = await request.get('/api/club_core/places?pageSize=100', {
      headers: { authorization: `Bearer ${club.adminToken}` },
    })
    const stored = (
      (await places.json()) as { items?: { id: string; name: string; geoLat: number; geoLng: number }[] }
    ).items?.find((item) => item.name === 'Orlik 1803')
    expect(stored).toMatchObject({ geoLat: 52.2297, geoLng: 21.0122 })
    await page.goto(`/backend/club/places/${String(stored?.id)}/edit`)
    await expect(page.getByTestId('place-geoLat')).toHaveValue('52.2297')
    await expect(page.getByTestId('place-map-pin')).toHaveAttribute('open', '')

    // Today: the administrator leads no group, so the empty calendar part says it shows only their own sessions.
    await page.goto('/club')
    const today = page.getByTestId('club-today-no-group')
    await expect(today).toContainText(uiText('activities.club.noGroup.text'))
    await expect(page.getByTestId('club-today-no-group-link')).toHaveAttribute(
      'href',
      '/backend/activities/occurrences',
    )
    await page.screenshot({ path: testInfo.outputPath('1803-today-no-group.png'), fullPage: true })

    // The calendar says the same above its empty list.
    await page.goto('/club/calendar')
    await expect(page.getByTestId('club-calendar-no-group')).toContainText(uiText('activities.club.noGroup.text'))
    await expect(page.getByTestId('club-calendar-no-group-text-link')).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('1803-calendar-no-group.png'), fullPage: true })
    const violations = await scanInColorSchemes(
      page,
      testInfo,
      '/club/calendar no group',
      async () => {
        await expect(page.getByTestId('club-calendar-no-group')).toBeVisible()
      },
      { platformBaseline: true },
    )
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
