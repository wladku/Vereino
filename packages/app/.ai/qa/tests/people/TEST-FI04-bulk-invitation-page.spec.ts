import { expect, test, type Page } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { bulkFamilies } from '../_fixtures/bulk-invitations'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { uiText } from '../_fixtures/ui-text'

// Family invitations after the import spec phase 1 (#1846; REQ-FI01, REQ-FI02, J-FI01, AC-FI01, AC-FI02): TEST-FI04 —
// the administrator opens People → Invitations on the TEST-FI01 families. In pl and en the page shows the categories as
// tabs with their counts ("No birth date" lists Dorota with the reason and a link to her page); it has no blocking axe
// violation in light and dark mode and no horizontal overflow at 375 px. **Send** asks for a confirmation, shows the
// progress and ends with "3 invited, 0 failed"; the preview read again shows the empty state. No console error and no
// 403/404 from the API along the way.
test.describe.configure({ timeout: 420_000 })

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

function watch(page: Page): { errors: string[] } {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('response', (response) => {
    const url = response.url()
    if (url.includes('/api/') && (response.status() === 403 || response.status() === 404)) {
      errors.push(`${String(response.status())} ${url}`)
    }
  })
  return { errors }
}

test('TEST-FI04 the administrator previews and sends the invitations from the panel page', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-fi04')
  try {
    const families = await bulkFamilies(request, club, 'test-fi04')
    page.setDefaultTimeout(30_000)
    const watched = watch(page)
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)

    const ready = async () => {
      await expect(page.getByTestId('people-bulk-will-invite')).toBeVisible()
    }
    for (const locale of ['pl', 'en'] as const) {
      await setLocale(page, locale)
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto('/backend/people/invitations')
      await ready()
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.getByTestId('people-bulk-will-invite')).toContainText('3')
      const tabs = page.getByTestId('people-bulk-tabs')
      await expect(tabs.getByRole('tab')).toHaveCount(6)
      await expect(page.getByTestId('people-bulk-count-toInvite')).toHaveText('3')
      await expect(page.getByTestId('people-bulk-count-noEmail')).toHaveText('1')
      await expect(page.getByTestId('people-bulk-count-noBirthDate')).toHaveText('1')
      await expect(page.getByTestId('people-bulk-count-sharedEmail')).toHaveText('1')
      await expect(page.getByTestId('people-bulk-count-joined')).toHaveText('1')
      const list = page.getByTestId('people-bulk-invitations')
      for (const name of ['Anna Adamska', 'Bogdan Bielski', 'Ewa Ewska'])
        await expect(list.getByText(name)).toBeVisible()

      // "No birth date": Dorota with the reason and a link to her page.
      await tabs.getByRole('tab', { name: uiText('people.invitations.bulk.tabs.noBirthDate') }).click()
      const dorota = list.getByRole('link', { name: 'Dorota Dudek' })
      await expect(dorota).toHaveAttribute('href', `/backend/people/persons/${families.noBirthDate.personId}`)
      await expect(list.getByText(uiText('people.invitations.bulk.reason.noBirthDate', { exact: true }))).toBeVisible()
      await tabs.getByRole('tab', { name: uiText('people.invitations.bulk.tabs.toInvite') }).click()

      // Evidence for the pull request (kept in the test's output directory).
      await page.screenshot({ path: testInfo.outputPath(`fi04-preview-${locale}-1280.png`), fullPage: true })
      if (locale === 'en') {
        await prepareForAccessibilityScan(page)
        const violations = await scanInColorSchemes(page, testInfo, '/backend/people/invitations', ready)
        expect(violations).toEqual({})
        await page.emulateMedia({ colorScheme: 'light' })
      }
      await page.setViewportSize({ width: 375, height: 812 })
      await page.reload()
      await ready()
      await expectNoPageOverflow(page)
      await page.screenshot({ path: testInfo.outputPath(`fi04-preview-${locale}-375.png`), fullPage: true })
    }

    // Send: confirm, progress, result; the preview read again is empty.
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.reload()
    await ready()
    await page.getByTestId('people-bulk-send').click()
    const dialog = page.getByRole('alertdialog')
    await expect(dialog).toContainText(uiText('people.invitations.bulk.confirm.text'))
    await dialog.getByRole('button', { name: uiText('people.invitations.bulk.send', { params: { count: 3 } }) }).click()
    const result = page.getByTestId('people-bulk-result-summary')
    await expect(result).toHaveText(uiText('people.invitations.bulk.result', { params: { invited: 3, failed: 0 } }))
    await expect(page.getByTestId('people-bulk-result')).toBeFocused()
    // Nobody left to invite: the guardians still listed miss data, so the notice names that, not "invited" (#1985).
    await expect(page.getByTestId('people-bulk-empty')).toHaveAttribute('data-reason', 'needs_office')
    await expect(page.getByTestId('people-bulk-count-invited')).toHaveText('3')
    await expect(page.getByTestId('people-bulk-send')).toBeDisabled()
    await page.screenshot({ path: testInfo.outputPath('fi04-result-en-1280.png'), fullPage: true })

    expect(watched.errors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
