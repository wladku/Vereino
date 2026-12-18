import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { ownOutline, uniqueTopic } from '../_fixtures/library'
import { attachOutlineFile, readOutlineFiles } from '../_fixtures/outline-files'
import { pdf, png } from '../_fixtures/publication'
import { uiTextIn } from '../_fixtures/ui-text'

// Training outline attachments spec TEST-OA05 (REQ-OA03, AC-OA03, Q-OA09; #1732): an outline with two photos and a PDF
// prints the typed parts first, then each photo on a page of its own, then the attached PDFs by name, with the labels in
// the outline's language.
test.describe.configure({ timeout: 300_000 })

test('TEST-OA05 the print page shows the photos after the parts and lists the PDFs by name', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'test-oa05')
  try {
    const family = await familyFor(request, club)
    const coach = family.coach.token
    const outline = await ownOutline(request, coach, uniqueTopic('Wydruk z plikami'))
    let lock = outline.updatedAt
    for (const file of [
      { ...png([10, 120, 200], 24), name: 'Tablica 1.png' },
      { ...png([200, 120, 10], 24), name: 'Tablica 2.png' },
      pdf('Program PZPN.pdf'),
    ]) {
      const added = await attachOutlineFile(request, coach, outline.id, lock, file)
      expect(added.status, JSON.stringify(added.body)).toBe(201)
      lock = String(added.body?.updatedAt)
    }
    expect((await readOutlineFiles(request, coach, outline.id)).files).toHaveLength(3)

    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.goto(`/club/training/outlines/${outline.id}/print`)
    const sheet = page.getByTestId('training-print-sheet')
    await expect(sheet.getByTestId('training-print-part-cool_down')).toBeVisible()
    const photos = sheet.getByTestId('training-print-photo')
    await expect(photos).toHaveCount(2)
    await expect(photos.nth(0).getByRole('img', { name: 'Tablica 1.png' })).toBeVisible()
    await expect(photos.nth(1)).toContainText('Tablica 2.png')
    const pdfs = sheet.getByTestId('training-print-pdfs')
    await expect(pdfs).toContainText(uiTextIn('pl', 'training.print.sheet.attachedPdfs'))
    await expect(pdfs).toContainText('Program PZPN.pdf')
    // The order of the sheet: the parts, then the photos, then the PDFs.
    const order = await sheet.evaluate((element) =>
      Array.from(element.querySelectorAll('[data-testid]'))
        .map((node) => node.getAttribute('data-testid'))
        .filter(
          (id) =>
            id === 'training-print-part-cool_down' || id === 'training-print-photo' || id === 'training-print-pdfs',
        ),
    )
    expect(order).toEqual([
      'training-print-part-cool_down',
      'training-print-photo',
      'training-print-photo',
      'training-print-pdfs',
    ])
    // In print media each photo starts a page.
    await page.emulateMedia({ media: 'print' })
    await expect(photos.nth(0)).toHaveCSS('break-before', 'page')
  } finally {
    await club.cleanup()
  }
})
