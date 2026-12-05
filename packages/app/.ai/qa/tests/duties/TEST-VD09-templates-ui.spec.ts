import { expect, test } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { dutiesClubFor, dutiesView } from '../_fixtures/duties'
import { uiText } from '../_fixtures/ui-text'

// TEST-VD09 in the browser (volunteer duty spec REQ-VD09, S-D3, **From a template** in S-D1; #1127): at 375 px the
// section's coordinator prepares the template "Mecz domowy" with two duties on `/club/duties/templates`; the coach of
// the session opens **From a template**, sees the preview and adds both duties in one step. The templates page is
// axe-clean and does not overflow in en and pl, light and dark; no duties read is refused.
test.describe.configure({ timeout: 600_000 })

test('TEST-VD09 the coordinator prepares a template and the coach applies it in the browser', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-vd09-templates-ui')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence, coordinator, coach } = duties
    const refused: string[] = []
    page.on('response', (response) => {
      if (response.url().includes('/api/duties/') && response.status() >= 400) {
        refused.push(`${String(response.status())} ${response.url()}`)
      }
    })
    await page.setViewportSize({ width: 375, height: 812 })

    // S-D3: the coordinator adds a template with two duties.
    await signInBrowser(page, request, club, coordinator.userId, coordinator.email)
    await page.goto('/club/duties/templates')
    await expect(page.getByTestId('duties-templates-empty')).toBeVisible()
    await page.getByTestId('duties-template-add').click()
    const form = page.getByTestId('duties-template-form')
    await form.getByTestId('duties-template-name').fill('Mecz domowy')
    const first = form.getByTestId('duties-template-item').nth(0)
    await first.getByTestId('duties-template-item-name').fill('Bufet')
    await first.getByTestId('duties-template-item-capacity').fill('2')
    await first.getByTestId('duties-template-item-offset').fill('-60')
    await first.getByTestId('duties-template-item-duration').fill('240')
    await form.getByTestId('duties-template-item-add').click()
    const second = form.getByTestId('duties-template-item').nth(1)
    await second.getByTestId('duties-template-item-name').fill('Rozstawienie')
    await second.getByTestId('duties-template-item-capacity').fill('2')
    await second.getByTestId('duties-template-item-offset').fill('-60')
    await second.getByTestId('duties-template-item-duration').fill('45')
    await second.getByTestId('duties-template-item-audience').selectOption('section')
    await form.getByTestId('duties-template-save').click()
    await expect(page.getByTestId('duties-template')).toHaveCount(1)
    await expect(page.getByTestId('duties-templates-live')).toHaveText(uiText('duties.templates.added'))

    // en and pl, light and dark, 375 px: no overflow, axe-clean.
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto('/club/duties/templates')
      await expect(page.getByTestId('duties-template')).toHaveCount(1)
      await expectNoPageOverflow(page, 375)
      await prepareForAccessibilityScan(page)
      const violations = await scanInColorSchemes(page, testInfo, `duty templates ${locale}`, async () => {
        await expect(page.getByTestId('duties-template')).toBeVisible()
      })
      expect(violations).toEqual({})
    }

    // S-D1: the coach adds both duties from the template in one step.
    await switchBrowserUser(page, request, club, coach.userId, coach.email)
    await page.goto(`/club/occurrences/${occurrence}`)
    const staff = page.getByTestId('duties-staff')
    await expect(staff.getByTestId('duties-staff-empty')).toBeVisible()
    await staff.getByTestId('duties-from-template').click()
    const sheet = page.getByTestId('duties-template-sheet')
    await sheet.getByTestId('duties-template-option').first().check()
    await expect(sheet.getByTestId('duties-template-preview').locator('li')).toHaveCount(2)
    await sheet.getByTestId('duties-template-apply').click()
    await expect(staff.getByTestId('duties-slot')).toHaveCount(2)
    await expect(page.getByTestId('duties-staff-live')).toHaveText(uiText('duties.templates.apply.done'))
    // The browser sign-in ended the coach's API token (lesson `sign-in-browser-ends-the-api-token`): read as a guardian.
    const view = await dutiesView(request, duties.g1.token, occurrence)
    expect(view.body?.slots.map((slot) => [slot.name, slot.capacity, slot.audience])).toEqual([
      ['Bufet', 2, 'group'],
      ['Rozstawienie', 2, 'section'],
    ])
    expect(refused).toEqual([])
  } finally {
    await club.cleanup()
  }
})
