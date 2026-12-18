import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { familyFor } from '../_fixtures/attendance'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { ownOutline, uniqueTopic } from '../_fixtures/library'
import { OUTLINE_LOCK_HEADER, attachOutlineFile, readOutlineFiles } from '../_fixtures/outline-files'
import { phoneJpeg } from '../_fixtures/pictures'
import { pdf, png } from '../_fixtures/publication'

// Training outline attachments spec TEST-OA02 (REQ-OA01, REQ-OA02, REQ-OA07, AC-OA01, AC-OA02, AC-OA07, DD-OA03, DD-OA04,
// DD-OA07, DD-OA09; #1732) and the phase 1 exit gate: on a 375 px phone a coach attaches a photo and a PDF to a typed
// outline and opens both, in English and in Polish, light and dark. Through the API: a phone JPEG is stored without its
// EXIF block (GPS) and comment; a PDF is served inline in a sandbox with `nosniff`; a sixth file, an 11 MB PDF and an
// HTML file named `.pdf` are refused with their codes; a stale lock token answers 409; a file read through another
// outline of the same club answers 404; removing a file drops it from the list and its route.
test.describe.configure({ timeout: 360_000 })

const LOCK = OUTLINE_LOCK_HEADER
const attach = attachOutlineFile
const readOutline = readOutlineFiles

test('TEST-OA02 a coach attaches a photo and a PDF on the phone and opens both; the routes check bytes, limits and locks', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-oa02')
  try {
    const family = await familyFor(request, club)
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    const password = await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    const coach = await getAuthToken(request, family.coach.email, password)
    const outline = await ownOutline(request, coach, uniqueTopic('Pliki konspektu'))

    // --- The phone: the Files section is empty, then a photo and a PDF are attached and opened ---
    await page.goto(`/club/training/outlines/${outline.id}`)
    const files = page.getByTestId('training-files')
    await expect(files.getByTestId('training-files-empty')).toBeVisible()
    const photo = png([200, 40, 40], 32)
    await files.getByTestId('training-file-input').setInputFiles({ ...photo, name: 'Tablica.png' })
    await expect(page.getByTestId('training-files').getByTestId('training-file')).toHaveCount(1)
    await page.getByTestId('training-files').getByTestId('training-file-input').setInputFiles(pdf('Rozgrzewka.pdf'))
    const rows = page.getByTestId('training-files').getByTestId('training-file')
    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0)).toHaveAttribute('data-kind', 'photo')
    await expect(rows.nth(1)).toHaveAttribute('data-kind', 'pdf')
    await expect(rows.nth(1).getByTestId('training-file-name')).toContainText('Rozgrzewka.pdf')

    // The photo opens full screen.
    await rows.nth(0).getByTestId('training-file-open').click()
    const dialog = page.getByTestId('training-file-photo')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('img', { name: 'Tablica.png' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    // The PDF opens in a new tab, inline and sandboxed.
    const [popup, opened] = await Promise.all([
      page.waitForEvent('popup'),
      page
        .context()
        .waitForEvent(
          'response',
          (response) => response.url().includes('/files/') && response.request().method() === 'GET',
        ),
      rows.nth(1).getByTestId('training-file-open').click(),
    ])
    expect(opened.status()).toBe(200)
    expect(opened.headers()['content-type']).toBe('application/pdf')
    expect(opened.headers()['content-disposition']).toMatch(/^inline/)
    expect(opened.headers()['content-security-policy']).toBe("default-src 'none'; sandbox")
    expect(opened.headers()['x-content-type-options']).toBe('nosniff')
    await popup.close()

    // --- Both languages, light and dark: the editor with its files passes axe and fits the phone ---
    await prepareForAccessibilityScan(page)
    const editorReady = async () => {
      await expect(page.getByTestId('training-files').getByTestId('training-file')).toHaveCount(2)
    }
    for (const locale of ['en', 'pl'] as const) {
      await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
      await page.goto(`/club/training/outlines/${outline.id}`)
      expect(
        await scanInColorSchemes(page, testInfo, `/club/training/outlines/[id] files (${locale})`, editorReady),
      ).toEqual({})
      await page.emulateMedia({ colorScheme: 'light' })
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
    }

    // --- The API: a phone photo is stored without its metadata ---
    let current = await readOutline(request, coach, outline.id)
    const jpeg = await attach(request, coach, outline.id, current.updatedAt, phoneJpeg())
    expect(jpeg.status, JSON.stringify(jpeg.body)).toBe(201)
    expect(jpeg.body?.file?.kind).toBe('photo')
    const stored = await request.get(String(jpeg.body?.file?.url), { headers: { authorization: `Bearer ${coach}` } })
    expect(stored.status()).toBe(200)
    expect(stored.headers()['content-type']).toBe('image/jpeg')
    const bytes = (await stored.body()).toString('binary')
    expect(bytes).not.toContain('SECRET-PITCH')
    expect(bytes).not.toContain('SECRET-COMMENT')
    // The stripper keeps only the orientation of the EXIF block (`@vereino/core` `stripImageMetadata`).
    expect(bytes).not.toContain('GPSLatitude')

    // Wrong format by its bytes, too large, a stale lock token.
    current = await readOutline(request, coach, outline.id)
    const html = await attach(request, coach, outline.id, current.updatedAt, {
      name: 'plan.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('<html><script>alert(1)</script></html>'),
    })
    expect(html.status, JSON.stringify(html.body)).toBe(422)
    expect(html.body?.code).toBe('outline_file_format_unsupported')
    const big = Buffer.alloc(11 * 1024 * 1024)
    Buffer.from('%PDF-1.7\n').copy(big)
    const tooLarge = await attach(request, coach, outline.id, current.updatedAt, {
      name: 'big.pdf',
      mimeType: 'application/pdf',
      buffer: big,
    })
    expect(tooLarge.status, JSON.stringify(tooLarge.body)).toBe(422)
    expect(tooLarge.body?.code).toBe('outline_file_too_large')
    const stale = await attach(request, coach, outline.id, '2020-01-01T00:00:00.000Z', pdf('Stary.pdf'))
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)

    // Five files at most.
    current = await readOutline(request, coach, outline.id)
    expect(current.files).toHaveLength(3)
    let lock = current.updatedAt
    for (const name of ['Czwarty.pdf', 'Piaty.pdf']) {
      const added = await attach(request, coach, outline.id, lock, pdf(name))
      expect(added.status, JSON.stringify(added.body)).toBe(201)
      lock = String(added.body?.updatedAt)
    }
    const sixth = await attach(request, coach, outline.id, lock, pdf('Szosty.pdf'))
    expect(sixth.status, JSON.stringify(sixth.body)).toBe(422)
    expect(sixth.body?.code).toBe('outline_files_limit_reached')

    // A file is read only through the outline that lists it.
    const other = await ownOutline(request, coach, uniqueTopic('Inny konspekt'))
    const firstFile = current.files[0]
    const through = await request.get(`/api/training/outlines/${other.id}/files/${firstFile.attachmentId}`, {
      headers: { authorization: `Bearer ${coach}` },
    })
    expect(through.status()).toBe(404)
    // A client cannot slip a file into an update: the server keeps its own list (DD-OA07).
    const update = await call(request, 'PUT', '/api/training/outlines', coach, {
      data: { id: other.id, topic: 'Inny konspekt — zmiana', files: [firstFile] },
      headers: { [LOCK]: other.updatedAt },
    })
    expect([200, 400]).toContain(update.status)
    expect((await readOutline(request, coach, other.id)).files).toEqual([])

    // Removing a file takes it off the list and its route.
    const removed = await call(
      request,
      'DELETE',
      `/api/training/outlines/${outline.id}/files/${firstFile.attachmentId}`,
      coach,
      {
        headers: { [LOCK]: lock },
      },
    )
    expect(removed.status, JSON.stringify(removed.body)).toBe(200)
    const after = await readOutline(request, coach, outline.id)
    expect(after.files.map((file) => file.attachmentId)).not.toContain(firstFile.attachmentId)
    expect(after.files).toHaveLength(4)
    const gone = await request.get(firstFile.url, { headers: { authorization: `Bearer ${coach}` } })
    expect(gone.status()).toBe(404)

    // Another coach (the pool group's) cannot read the outline's files.
    const foreign = await request.get(after.files[0].url, {
      headers: { authorization: `Bearer ${family.instructor.token}` },
    })
    expect(foreign.status()).toBe(403)
  } finally {
    await club.cleanup()
  }
})
