import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { ownOutline, uniqueTopic } from '../_fixtures/library'
import { readOutlineFiles } from '../_fixtures/outline-files'
import { pdf } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// Training outline attachments spec TEST-OA07 (REQ-OA01, AC-OA01; #1732): in the back office the club administrator
// attaches a PDF to a coach's outline in `/backend/training/outlines/[id]` and removes it again, with the same result as
// on the phone; the outline list shows how many files each outline carries.
test.describe.configure({ timeout: 300_000 })

test('TEST-OA07 the administrator attaches and removes a file in the panel; the list counts the files', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'test-oa07')
  try {
    const family = await familyFor(request, club)
    const coach = family.coach.token
    const topic = uniqueTopic('Panel z plikami')
    const outline = await ownOutline(request, coach, topic)

    await page.setViewportSize({ width: 1280, height: 900 })
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    await page.goto(`/backend/training/outlines/${outline.id}`)
    const panel = page.getByTestId('training-backend-outline-files')
    await expect(panel.getByTestId('training-files-empty')).toBeVisible()
    await panel.getByTestId('training-file-input').setInputFiles(pdf('Konspekt papierowy.pdf'))
    await expect(page.getByTestId('training-backend-outline-files').getByTestId('training-file')).toHaveCount(1)
    // The browser sign-in ended the administrator's API token (lesson `sign-in-browser-ends-the-api-token`).
    const read = await readOutlineFiles(request, coach, outline.id)
    expect(read.files.map((file) => file.fileName)).toEqual(['Konspekt papierowy.pdf'])

    // The list's Files column.
    await page.goto('/backend/training/outlines')
    const row = page.getByRole('row').filter({ hasText: topic })
    await expect(row.getByTestId('training-backend-file-count')).toHaveText('1')

    // Remove it again (confirmed).
    await page.goto(`/backend/training/outlines/${outline.id}`)
    await page.getByTestId('training-backend-outline-files').getByTestId('training-file-remove').click()
    const confirm = page.getByRole('alertdialog').or(page.getByRole('dialog'))
    await confirm.getByRole('button', { name: uiText('training.files.remove', { exact: true }) }).click()
    await expect(page.getByTestId('training-backend-outline-files').getByTestId('training-files-empty')).toBeVisible()
    expect((await readOutlineFiles(request, coach, outline.id)).files).toEqual([])
  } finally {
    await club.cleanup()
  }
})
