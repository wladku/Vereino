import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { familyFor } from '../_fixtures/attendance'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { ensureLibrary, ownOutline, publishOutline, readEntry, uniqueTopic } from '../_fixtures/library'
import {
  OUTLINE_LOCK_HEADER,
  attachOutlineFile,
  createOutlineFromFile,
  readOutlineFiles,
} from '../_fixtures/outline-files'
import { pdf, png } from '../_fixtures/publication'

// Training outline attachments spec TEST-OA06, the typed-outline case of phase 1 (REQ-OA06, BR-OA3, Q-OA06, DD-OA06;
// #1732): a typed outline with a photo and a PDF is published to the shared library without its files — the entry
// names no file and lists no image of them — and club B's copy of the entry carries no files. Phase 2 (#1733): a
// file-only outline is refused with 409 `outline_needs_typed_parts` and its publish panel says why and offers no level;
// once the coach types an exercise it is published, again without its file.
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

test('TEST-OA06 a file-only outline is refused by the library; typed later, it is published without its file', async ({
  page,
  request,
}) => {
  ensureLibrary()
  const club = await createClub(request, 'test-oa06-f')
  try {
    const family = await familyFor(request, club)
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    const password = await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    const coach = await getAuthToken(request, family.coach.email, password)
    const topic = uniqueTopic('Konspekt tylko z pliku')
    const created = await createOutlineFromFile(request, coach, png([40, 40, 200], 16), { topic })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const outlineId = String(created.body?.id)

    const refused = await publishOutline(request, coach, outlineId, { visibility: 'clubs', acceptTerms: true })
    expect(refused.status, JSON.stringify(refused.body)).toBe(409)
    expect(refused.body?.code).toBe('outline_needs_typed_parts')

    // The publish panel says why and offers no level.
    await page.goto(`/club/training/outlines/${outlineId}`)
    const panel = page.getByTestId('training-publish-panel')
    await expect(panel.getByTestId('training-publish-file-only')).toBeVisible()
    await expect(panel.getByTestId('training-publish-visibility')).toHaveCount(0)
    await expect(panel.getByTestId('training-publish-submit')).toHaveCount(0)

    // Typed later (an exercise and an age category), it is published — still without its file.
    const current = await readOutlineFiles(request, coach, outlineId)
    const typed = await call(request, 'PUT', '/api/training/outlines', coach, {
      headers: { [OUTLINE_LOCK_HEADER]: current.updatedAt },
      data: {
        id: outlineId,
        ageCategory: 'U11',
        parts: {
          warm_up: [{ name: 'Rondo 4×1', minutes: 15, organisation: '', coachingPoints: '', image: null }],
          main: [],
          cool_down: [],
        },
      },
    })
    expect(typed.status, JSON.stringify(typed.body)).toBe(200)
    const shared = await publishOutline(request, coach, outlineId, { visibility: 'clubs', acceptTerms: true })
    expect(shared.status, JSON.stringify(shared.body)).toBe(201)
    const entry = await readEntry(request, coach, String(shared.body?.entryId))
    expect(entry.status, JSON.stringify(entry.body)).toBe(200)
    expect(JSON.stringify(entry.body)).not.toContain(String(created.body?.file?.attachmentId))
  } finally {
    await club.cleanup()
  }
})
