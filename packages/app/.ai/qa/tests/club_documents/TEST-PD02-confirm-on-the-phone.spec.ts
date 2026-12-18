import { expect, test } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { confirmationRows, documentsClubFor, draftDocument, published } from '../_fixtures/club-documents'

// TEST-PD02 (participation declarations spec REQ-PD03–PD05, J-PD02; #1697): at 375 px a guardian of two children of
// the section opens the Today card, the document, and confirms for both in one action; two rows (`guardian`, `app`,
// the version's hash) are recorded; the card is gone; the second guardian of one child sees it confirmed with the
// first guardian's name; no club_documents read is refused on Today; the page does not overflow and is axe-clean in
// en and pl, light and dark.
test.describe.configure({ timeout: 600_000 })

test('TEST-PD02 a guardian confirms for two children on the phone', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'test-pd02-confirm-ui')
  try {
    const docs = await documentsClubFor(request, club)
    const id = await draftDocument(request, docs.admin, { scopeKind: 'section', sectionId: docs.section })
    await published(request, docs.admin, id)
    const refused: string[] = []
    page.on('response', (response) => {
      if (response.url().includes('/api/club_documents/') && response.status() >= 400) {
        refused.push(`${String(response.status())} ${response.url()}`)
      }
    })
    await page.setViewportSize({ width: 375, height: 812 })

    await signInBrowser(page, request, club, docs.g1.userId, docs.g1.email)
    await page.goto('/club')
    const card = page.getByTestId('club-today-documents')
    await expect(card).toBeVisible()
    await page.getByTestId('club-today-documents-link').click()
    await expect(page).toHaveURL(/\/club\/documents$/)
    await page.getByTestId('club-documents-row').first().click()
    await expect(page.getByTestId('club-document-title')).toBeVisible()

    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto(`/club/documents/${id}`)
      await expect(page.getByTestId('club-document-subject')).toHaveCount(3)
      await expectNoPageOverflow(page, 375)
      await prepareForAccessibilityScan(page)
      const violations = await scanInColorSchemes(page, testInfo, `document ${locale}`, async () => {
        await expect(page.getByTestId('club-document-confirm')).toBeVisible()
      })
      expect(violations).toEqual({})
    }

    // G1 confirms for C1 and C2 and leaves the teen unticked.
    await page.locator(`[data-testid="club-document-subject"][data-person-id="${docs.teen.personId}"]`).click()
    await page.getByTestId('club-document-confirm').click()
    await expect(page.getByTestId('club-document-confirmed')).toHaveCount(2)
    const rows = await confirmationRows(id)
    expect(rows.map((row) => row.subject_person_id).sort()).toEqual([docs.c1, docs.c2].sort())
    for (const row of rows)
      expect(row).toMatchObject({ by_person_id: docs.g1.personId, by_role: 'guardian', channel: 'app' })
    expect(new Set(rows.map((row) => row.body_sha256)).size).toBe(1)

    // The card stays while the teen awaits; once the teen is confirmed too it is gone.
    await page.reload()
    await expect(page.getByTestId('club-document-subject')).toHaveCount(1)
    await page.getByTestId('club-document-confirm').click()
    await expect(page.getByTestId('club-document-confirmed')).toHaveCount(3)
    await page.goto('/club')
    await expect(page.getByTestId('club-today-documents')).toHaveCount(0)

    // The second guardian of C1 sees it confirmed by G1.
    await switchBrowserUser(page, request, club, docs.g3.userId, docs.g3.email)
    await page.goto(`/club/documents/${id}`)
    await expect(page.getByTestId('club-document-confirmed')).toContainText('Anna Kowalska')
    await expect(page.getByTestId('club-document-confirm')).toHaveCount(0)
    expect(refused).toEqual([])
  } finally {
    await club.cleanup()
  }
})
