import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { call, createClub } from '../_fixtures/club'
import { ensureLibrary, ownOutline, publishOutline, readEntry, uniqueTopic } from '../_fixtures/library'
import { attachOutlineFile, readOutlineFiles } from '../_fixtures/outline-files'
import { pdf, png } from '../_fixtures/publication'

// Training outline attachments spec TEST-OA06, the typed-outline case of phase 1 (REQ-OA06, BR-OA3, Q-OA06, DD-OA06;
// #1732): a typed outline with a photo and a PDF is published to the shared library without its files — the entry
// names no file and lists no image of them — and club B's copy of the entry carries no files. The publish refusal of a
// file-only outline is phase 2.
test.describe.configure({ timeout: 300_000 })

test('TEST-OA06 a typed outline is published without its files and the library copy carries none', async ({
  request,
}) => {
  ensureLibrary()
  const clubA = await createClub(request, 'test-oa06-a')
  const clubB = await createClub(request, 'test-oa06-b')
  try {
    const familyA = await familyFor(request, clubA)
    const familyB = await familyFor(request, clubB)
    const coach = familyA.coach.token
    const topic = uniqueTopic('Konspekt z plikami do biblioteki')
    const outline = await ownOutline(request, coach, topic)
    const photo = await attachOutlineFile(request, coach, outline.id, outline.updatedAt, png([90, 90, 200], 16))
    expect(photo.status, JSON.stringify(photo.body)).toBe(201)
    const doc = await attachOutlineFile(request, coach, outline.id, String(photo.body?.updatedAt), pdf('Sekret.pdf'))
    expect(doc.status, JSON.stringify(doc.body)).toBe(201)
    const files = (await readOutlineFiles(request, coach, outline.id)).files
    expect(files).toHaveLength(2)

    const shared = await publishOutline(request, coach, outline.id, { visibility: 'clubs', acceptTerms: true })
    expect(shared.status, JSON.stringify(shared.body)).toBe(201)
    const entryId = String(shared.body?.entryId)

    // The entry, as club B reads it: the typed content, no file.
    const entry = await readEntry(request, familyB.coach.token, entryId)
    expect(entry.status, JSON.stringify(entry.body)).toBe(200)
    expect(entry.body?.topic).toBe(topic)
    expect(entry.body).not.toHaveProperty('files')
    expect(entry.body?.images).toEqual([])
    const text = JSON.stringify(entry.body)
    for (const file of files) {
      expect(text).not.toContain(file.attachmentId)
      expect(text).not.toContain(file.fileName)
    }

    // Club B copies it: the copy has no files.
    const copy = await call<{ id: string }>(
      request,
      'POST',
      `/api/training/library/${entryId}/copy`,
      familyB.coach.token,
    )
    expect(copy.status, JSON.stringify(copy.body)).toBe(201)
    const copied = await readOutlineFiles(request, familyB.coach.token, String(copy.body?.id))
    expect(copied.files).toEqual([])
  } finally {
    await clubB.cleanup()
    await clubA.cleanup()
  }
})
