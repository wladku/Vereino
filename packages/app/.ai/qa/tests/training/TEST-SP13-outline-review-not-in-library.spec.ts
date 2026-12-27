import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { call, createClub } from '../_fixtures/club'
import { ensureLibrary, publishOutline, readEntry, uniqueTopic } from '../_fixtures/library'
import { readOutline, reviewOutline, seedReviewSession, submitted } from '../_fixtures/review'

// Season plan and inspection pack spec TEST-SP13 (*Data Model* → "The library snapshot (publish) carries no review or
// plan fields"; #2028): the coach's outline, returned by the coordinator with a note, is shared with clubs on Vereino.
// The library entry — as the API shows it and as the library tenant stores it — holds no review status, reviewer or
// note; a copy of the entry back into the club starts as a draft without a note.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SP13 a published outline carries no review into the library', async ({ request }) => {
  test.setTimeout(300_000)
  ensureLibrary()
  const club = await createClub(request, 'test-sp13')
  try {
    const topic = uniqueTopic('Rondo z presją')
    const { family, outlineId } = await seedReviewSession(request, club, { topic })
    const coach = family.coach.token
    const note = `Uwaga koordynatora ${topic}`
    const version = await submitted(request, coach, outlineId)
    const returned = await reviewOutline(request, family.academyCoordinator.token, outlineId, {
      decision: 'return',
      note,
      updatedAt: version,
    })
    expect(returned.status, JSON.stringify(returned.body)).toBe(200)

    const shared = await publishOutline(request, coach, outlineId, { visibility: 'clubs', acceptTerms: true })
    expect(shared.status, JSON.stringify(shared.body)).toBe(201)
    const entryId = String(shared.body?.entryId)

    // --- The entry as the API shows it ---
    const entry = await readEntry(request, coach, entryId)
    expect(entry.status, JSON.stringify(entry.body)).toBe(200)
    const shown = JSON.stringify(entry.body)
    expect(shown).not.toContain(note)
    expect(shown).not.toMatch(/review/i)

    // --- The entry as the library tenant stores it ---
    const stored = await withClient(async (client) => {
      const result = await client.query<{ row: string }>(
        'select row_to_json(e)::text as row from training_library_entries e where e.id = $1',
        [entryId],
      )
      return result.rows[0]?.row ?? ''
    })
    expect(stored).toContain(topic)
    expect(stored).not.toContain(note)
    expect(stored).not.toMatch(/review/i)

    // --- A copy back into the club starts as a draft without a note ---
    const copy = await call<{ id: string }>(request, 'POST', `/api/training/library/${entryId}/copy`, coach)
    expect(copy.status, JSON.stringify(copy.body)).toBe(201)
    const copied = await readOutline(request, coach, String(copy.body?.id))
    expect(copied.review).toEqual({ status: 'draft', note: null, reviewedAt: null, reviewerName: null })
    // The original keeps its review.
    expect((await readOutline(request, coach, outlineId)).review.note).toBe(note)
  } finally {
    await club.cleanup()
  }
})
