import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { csvFile, familiesCsv, getImport, importRows, previewImport, type SheetCell } from '../_fixtures/imports'
import { uiText } from '../_fixtures/ui-text'

// #1795: in the import review an administrator decides rows one after another as fast as the buttons allow. The
// buttons used to come back before the rows were read again, so a quick second click sent the decided row's spent
// lock token and the server answered 409 ("record changed"). Every decision here — a different row right after
// another, and a changed decision on the same row — must go through, with and without the "Needs decision" filter.
test.describe.configure({ timeout: 300_000 })

const ROWS = 20

/** Rows 2–21 of the sheet: children without a PESEL, so every row waits in the review queue. */
function reviewRows(): SheetCell[][] {
  return Array.from({ length: ROWS }, (_, index) => [
    'Jan',
    `Bezpeselu${String.fromCharCode(65 + index)}`,
    '15.03.2017',
    null,
    'Ewa',
    `Bezpeselu${String.fromCharCode(65 + index)}`,
    null,
    null,
    null,
  ])
}

test('ISSUE-1795 import review: quick decisions on different rows and a changed decision on the same row all succeed', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1795')
  try {
    page.setDefaultTimeout(30_000)
    const preview = await previewImport(request, club.adminToken, csvFile(familiesCsv(reviewRows())))
    expect(preview.pendingDecisions).toBe(ROWS)
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    club.adminToken = await getAuthToken(request, club.tenant.email, password)

    const conflicts: string[] = []
    page.on('response', (response) => {
      if (response.request().method() === 'PUT' && response.status() === 409) conflicts.push(response.url())
    })

    await page.goto(`/backend/people/imports/${preview.id}`)
    await expect(page.getByTestId('people-import-status')).toBeVisible()
    await expect(page.getByTestId('people-import-row-2-create')).toBeVisible()

    // "All rows": each row is created and at once changed to skipped, then the next row follows.
    const half = ROWS / 2
    for (let rowNo = 2; rowNo < 2 + half; rowNo += 1) {
      await page.getByTestId(`people-import-row-${String(rowNo)}-create`).click()
      await page.getByTestId(`people-import-row-${String(rowNo)}-skip`).click()
    }

    // "Needs decision": a decided row leaves the list, the next one is created right after it.
    await page.getByTestId('people-import-filter-pending').click()
    for (let rowNo = 2 + half; rowNo < 2 + ROWS; rowNo += 1) {
      await page.getByTestId(`people-import-row-${String(rowNo)}-create`).click()
    }
    await expect(page.getByTestId(`people-import-row-${String(1 + ROWS)}-decision`)).toHaveCount(0)
    await expect(page.getByTestId('people-import-commit')).toBeEnabled()
    await expect(page.getByText(uiText('people.imports.rows.empty'))).toBeVisible()

    expect(conflicts).toEqual([])
    await expect(page.getByText(uiText('ui.forms.flash.recordModified'))).toHaveCount(0)
    const rows = await importRows(request, club.adminToken, preview.id)
    const decisions = Object.fromEntries(rows.map((row) => [row.rowNo, row.decision]))
    for (let rowNo = 2; rowNo < 2 + ROWS; rowNo += 1) {
      expect(decisions[rowNo], `row ${String(rowNo)}`).toBe(rowNo < 2 + half ? 'skip' : 'create')
    }
    const current = (await getImport(request, club.adminToken, preview.id)).body as { pendingDecisions: number }
    expect(current.pendingDecisions).toBe(0)
  } finally {
    await club.cleanup()
  }
})
