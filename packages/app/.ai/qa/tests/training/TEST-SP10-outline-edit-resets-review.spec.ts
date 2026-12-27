import { expect, test } from '@playwright/test'
import { undoByToken } from '@open-mercato/core/helpers/integration/undoHarness'
import { call, createClub } from '../_fixtures/club'
import { attachOutlineFile } from '../_fixtures/outline-files'
import { actionLogEntries } from '../_fixtures/people'
import { png } from '../_fixtures/publication'
import {
  OPTIMISTIC_LOCK,
  editOutline,
  readOutline,
  reviewOutline,
  seedReviewSession,
  submitted,
} from '../_fixtures/review'

// Season plan and inspection pack spec TEST-SP10 (*Editing a session outline* → "Edit after approval", design choice
// 2; #2028): any content change sets the review back to `draft`, whatever it was, and the last review note stays as
// history until the next review. The coach's outline is approved with a note; changing its goal makes it a draft with
// the note still shown. A save that changes nothing keeps the status. Each other content path resets it too: an image
// on an exercise, a file of the whole outline and their removal; a submitted outline edited before the review is a
// draft again; the undo of an edit made before an approval puts the old content back and makes it a draft too.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SP10 a content change sets an approved or submitted outline back to draft and keeps the note', async ({
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sp10')
  try {
    const { family, outlineId } = await seedReviewSession(request, club)
    const coach = family.coach.token
    const coordinator = family.academyCoordinator.token
    const approve = async (note: string | null = null) => {
      const version = await submitted(request, coach, outlineId)
      const answer = await reviewOutline(request, coordinator, outlineId, {
        decision: 'approve',
        note,
        updatedAt: version,
      })
      expect(answer.status, JSON.stringify(answer.body)).toBe(200)
      expect(answer.body?.reviewStatus).toBe('approved')
    }

    // --- Edit after approval: the goal changes → draft, the note stays visible as history ---
    await approve('Dobrze, dodaj więcej gier')
    const unchanged = await readOutline(request, coach, outlineId)
    const same = await editOutline(request, coach, outlineId, { goal: unchanged.goal })
    expect(same.status).toBe(200)
    expect((await readOutline(request, coach, outlineId)).review.status).toBe('approved')
    const changed = await editOutline(request, coach, outlineId, { goal: 'Odbiór piłki w pojedynku' })
    expect(changed.status).toBe(200)
    const draft = await readOutline(request, coach, outlineId)
    expect(draft.review.status).toBe('draft')
    expect(draft.review.note).toBe('Dobrze, dodaj więcej gier')
    expect(draft.review.reviewerName).toBeTruthy()

    // --- A submitted outline changed before its review is a draft again ---
    await submitted(request, coach, outlineId)
    await editOutline(request, coach, outlineId, { topic: 'Rondo 5×2 – nowa wersja' })
    expect((await readOutline(request, coach, outlineId)).review.status).toBe('draft')

    // --- The undo of an edit: the approval never covers the restored content ---
    // Only the administrator's platform role holds `audit_logs.undo_self` in a test club (`createClub`).
    const admin = club.adminToken
    const edited = await editOutline(request, admin, outlineId, { goal: 'Prowadzenie piłki slalomem' })
    expect(edited.status).toBe(200)
    await approve()
    const editLog = (await actionLogEntries(request, admin, outlineId)).find(
      (item) => item.commandId === 'training.outlines.update',
    )
    expect(editLog?.undoToken, 'undo token of the edit').toBeTruthy()
    const undone = await undoByToken(request, admin, String(editLog?.undoToken))
    expect(undone.status(), await undone.text()).toBe(200)
    const restored = await readOutline(request, coach, outlineId)
    expect(restored.goal).toBe('Odbiór piłki w pojedynku')
    expect(restored.review.status).toBe('draft')

    // --- An image on an exercise and its removal ---
    await approve()
    const image = png([200, 40, 40], 16)
    const before = await readOutline(request, coach, outlineId)
    const uploaded = await request.post(`/api/training/outlines/${outlineId}/images`, {
      headers: { authorization: `Bearer ${coach}`, [OPTIMISTIC_LOCK]: before.updatedAt },
      multipart: {
        part: 'main',
        index: '0',
        file: { name: 'cwiczenie.png', mimeType: image.mimeType, buffer: image.buffer },
      },
    })
    expect(uploaded.status(), await uploaded.text()).toBe(201)
    const attachmentId = String(((await uploaded.json()) as { attachmentId?: string }).attachmentId)
    expect((await readOutline(request, coach, outlineId)).review.status).toBe('draft')
    await approve()
    const withImage = await readOutline(request, coach, outlineId)
    const removed = await call(request, 'DELETE', `/api/training/outlines/${outlineId}/images/${attachmentId}`, coach, {
      headers: { [OPTIMISTIC_LOCK]: withImage.updatedAt },
    })
    expect(removed.status, JSON.stringify(removed.body)).toBe(200)
    expect((await readOutline(request, coach, outlineId)).review.status).toBe('draft')

    // --- A file of the whole outline and its removal ---
    await approve()
    const photo = png([40, 40, 200], 16)
    const current = await readOutline(request, coach, outlineId)
    const added = await attachOutlineFile(request, coach, outlineId, current.updatedAt, {
      ...photo,
      name: 'tablica.png',
    })
    expect(added.status, JSON.stringify(added.body)).toBe(201)
    const fileId = String(added.body?.file?.attachmentId)
    expect((await readOutline(request, coach, outlineId)).review.status).toBe('draft')
    await approve()
    const withFile = await readOutline(request, coach, outlineId)
    const dropped = await call(request, 'DELETE', `/api/training/outlines/${outlineId}/files/${fileId}`, coach, {
      headers: { [OPTIMISTIC_LOCK]: withFile.updatedAt },
    })
    expect(dropped.status, JSON.stringify(dropped.body)).toBe(200)
    expect((await readOutline(request, coach, outlineId)).review.status).toBe('draft')
  } finally {
    await club.cleanup()
  }
})
