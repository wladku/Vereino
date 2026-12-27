import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import { editOutline, readOutline, reviewOutline, seedReviewSession, submitted } from '../_fixtures/review'

// Season plan and inspection pack spec TEST-SP15 (*Edge Cases* → "Concurrent edit and review"; #2028): the review
// carries the outline's `updatedAt` as the reviewer read it. When the coach changed the outline meanwhile, the review
// answers 409 `outline_changed` (the change has already set it back to draft) and nothing is recorded; a review with a
// version read before an earlier review (two reviewers at once) answers 409 `outline_changed` too. Read again and
// submitted again, the outline is reviewed.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SP15 a review of an outline changed since it was read answers 409 outline_changed', async ({ request }) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sp15')
  try {
    const { family, outlineId } = await seedReviewSession(request, club)
    const coach = family.coach.token
    const coordinator = family.academyCoordinator.token

    // --- The coordinator reads the submitted outline; the coach changes it before the review ---
    const read = await submitted(request, coach, outlineId)
    expect((await editOutline(request, coach, outlineId, { goal: 'Zmieniony cel' })).status).toBe(200)
    const stale = await reviewOutline(request, coordinator, outlineId, { decision: 'approve', updatedAt: read })
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)
    expect(stale.body?.code).toBe('outline_changed')
    const after = await readOutline(request, coach, outlineId)
    expect(after.review).toEqual({ status: 'draft', note: null, reviewedAt: null, reviewerName: null })
    expect(after.goal).toBe('Zmieniony cel')

    // --- Two reviewers with the same read: the second answers 409 `outline_changed` ---
    const fresh = await submitted(request, coach, outlineId)
    const first = await reviewOutline(request, coordinator, outlineId, {
      decision: 'return',
      note: 'Dodaj rozgrzewkę',
      updatedAt: fresh,
    })
    expect(first.status, JSON.stringify(first.body)).toBe(200)
    const second = await reviewOutline(request, club.adminToken, outlineId, { decision: 'approve', updatedAt: fresh })
    expect(second.status, JSON.stringify(second.body)).toBe(409)
    expect(second.body?.code).toBe('outline_changed')
    expect((await readOutline(request, coach, outlineId)).review.status).toBe('returned')

    // --- Read again and submitted again: reviewed ---
    const latest = await submitted(request, coach, outlineId)
    const approved = await reviewOutline(request, club.adminToken, outlineId, {
      decision: 'approve',
      updatedAt: latest,
    })
    expect(approved.status, JSON.stringify(approved.body)).toBe(200)
    expect((await readOutline(request, coach, outlineId)).review.status).toBe('approved')
  } finally {
    await club.cleanup()
  }
})
