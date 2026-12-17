import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { documentDetail, documentsClubFor, draftDocument } from '../_fixtures/club-documents'

// TEST-PD01 in the panel (participation declarations spec REQ-PD01, REQ-PD06, REQ-PD14, J-PD01; #1697): the
// administrator opens a section rules draft from the documents list, publishes it through the dialog that says how
// many people it asks, sees version 1 with its print link and the status table with 6 in scope, 1 without anybody who
// may confirm.
test.describe.configure({ timeout: 600_000 })

test('TEST-PD01 the administrator publishes from the panel and sees the status table', async ({ page, request }) => {
  const club = await createClub(request, 'test-pd01-panel')
  try {
    const docs = await documentsClubFor(request, club)
    const id = await draftDocument(request, docs.admin, { scopeKind: 'section', sectionId: docs.section })
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    await page.goto('/backend/club/documents')
    await expect(page.getByTestId('club-documents-list')).toBeVisible()
    await expect(page.getByTestId(`club-documents-row-${id}`)).toBeVisible()

    await page.goto(`/backend/club/documents/${id}`)
    await page.getByTestId('club-documents-publish').click()
    const dialog = page.getByTestId('club-documents-publish-dialog')
    await expect(dialog).toBeVisible()
    // The people who confirm: three guardians and the adult (the sixth participant has nobody).
    await expect(page.getByTestId('club-documents-publish-preview')).toContainText('4')
    await expect(page.getByTestId('club-documents-publish-preview')).toContainText('3')
    await expect(page.getByTestId('club-documents-publish-no-confirmer')).toBeVisible()
    await page.getByTestId('club-documents-publish-confirm').click()
    await expect(dialog).toBeHidden()

    await expect(page.getByTestId('club-documents-version-1')).toBeVisible()
    const detail = await documentDetail(request, docs.admin, id)
    const versionId = detail.body?.versions[0]?.id
    await expect(page.getByTestId('club-documents-version-1-print')).toHaveAttribute(
      'href',
      `/club/documents/versions/${String(versionId)}/print`,
    )
    await expect(page.getByTestId('club-documents-status-counts')).toBeVisible()
    await expect(page.getByTestId('club-documents-status-table')).toBeVisible()
    await expect(page.getByTestId('club-documents-status-table')).toContainText('Nikt Bezdaty')
  } finally {
    await club.cleanup()
  }
})
