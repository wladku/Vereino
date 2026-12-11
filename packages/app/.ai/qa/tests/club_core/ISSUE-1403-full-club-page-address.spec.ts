import { expect, test, type Page } from '@playwright/test'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { getAuthToken } from '../_fixtures/auth'
import { createClub, uniqueSuffix } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { publish } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1403: the publication page shows the club page's full address — origin included, never a bare `/p/<slug>` —
// as a link that opens the club page in a new tab, with **Copy** (the full address on the clipboard and a toast). While
// the slug is being typed the address follows it, greyed out with the reason until the page is saved. Thumb-sized
// controls and no sideways scroll at 375 px; no blocking axe violation in light and dark, in en and pl.
test.describe.configure({ timeout: 300_000 })

async function setLocale(page: Page, locale: 'en' | 'pl'): Promise<void> {
  expect((await page.request.post('/api/auth/locale', { data: { locale } })).ok()).toBe(true)
}

test('ISSUE-1403 publication page: full clickable address, copy and the live address while typing', async ({
  request,
  page,
}, testInfo) => {
  const club = await createClub(request, 'issue-1403')
  try {
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const adminToken = await getAuthToken(request, club.tenant.email, password)
    const slug = `i1403-${uniqueSuffix()}`
    await publish(request, adminToken, slug, ['contact'])
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])

    await page.goto('/backend/club/publication')
    const link = page.getByTestId('publication-public-link')
    await expect(link).toBeVisible()
    const href = await link.getAttribute('href')
    expect(href).toMatch(new RegExp(`^https?://[^/]+/p/${slug}$`))
    await expect(link).toContainText(href as string)
    await expect(link).toHaveAttribute('target', '_blank')

    // The link opens the club page.
    const [clubPage] = await Promise.all([page.context().waitForEvent('page'), link.click()])
    await clubPage.waitForLoadState('domcontentloaded')
    expect(clubPage.url()).toBe(href)
    await expect(clubPage.getByTestId('public-footer')).toBeVisible()
    await clubPage.close()

    // Copy puts the full address on the clipboard and says so.
    await page.getByTestId('publication-public-copy').click()
    await expect(page.getByText(uiText('foundation.address.copied', { exact: true })).first()).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(href)

    // Typing another slug shows the address it will have, greyed out with the reason, without link or actions.
    const next = `${slug}-nowy`
    await page.locator('[data-crud-field-id="publicSlug"] input').fill(next)
    const pending = page.getByTestId('publication-public-pending')
    await expect(pending).toHaveText(new RegExp(`^https?://[^/]+/p/${next}$`))
    await expect(page.getByTestId('publication-public-reason')).toHaveText(
      uiText('club_core.publication.preview.disabled.page_off', { exact: true }),
    )
    await expect(page.getByTestId('publication-public-link')).toHaveCount(0)
    await expect(page.getByTestId('publication-public-copy')).toHaveCount(0)

    // Phone: the address wraps, the controls are thumb-sized, nothing scrolls sideways; both locales, light and dark.
    for (const locale of ['en', 'pl'] as const) {
      await setLocale(page, locale)
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto('/backend/club/publication')
      await expect(page.getByTestId('publication-public-link')).toBeVisible()
      await expect(page.locator('[data-crud-field-id="publicSlug"]')).toContainText(
        uiText('club_core.publication.fields.publicSlug.help'),
      )
      await expectNoPageOverflow(page, 375)
      for (const id of ['publication-public-link', 'publication-public-copy']) {
        const box = await page.getByTestId(id).boundingBox()
        expect(box?.height ?? 0, id).toBeGreaterThanOrEqual(44)
      }
      await page
        .getByTestId('publication-public')
        .screenshot({ path: testInfo.outputPath(`address-375-${locale}.png`) })
      const violations = await scanInColorSchemes(
        page,
        testInfo,
        `publication page ${locale}`,
        async () => {
          await expect(page.getByTestId('publication-public-link')).toBeVisible()
        },
        { platformBaseline: true },
      )
      expect(violations).toEqual({})
    }
  } finally {
    await club.cleanup()
  }
})
