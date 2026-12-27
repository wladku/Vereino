import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { getOccurrence } from '../_fixtures/activities'
import { readAttendanceList, rowOf, saveAttendanceList, startNow } from '../_fixtures/attendance'
import { call, createClub } from '../_fixtures/club'
import {
  editOutline,
  readOutline,
  reviewOutline,
  seedReviewSession,
  submitOutline,
  submitted,
} from '../_fixtures/review'

// Season plan and inspection pack spec TEST-SP11 (*Outline review* → "Status never blocks"; #2028): the review is
// informational. A returned outline's session starts: the session reads as before, the coach checks attendance and
// saves it. The 72-hour lock is unchanged by the review: after the session ended more than 72 hours ago the outline is
// still read-only for an edit (409 `outline_locked`) whatever its status, while submitting and reviewing it — which
// change no content — still work.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SP11 a returned outline blocks neither the session nor attendance, and the lock stays as it was', async ({
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sp11')
  try {
    const { family, session, outlineId } = await seedReviewSession(request, club)
    const coach = family.coach.token
    const coordinator = family.academyCoordinator.token
    const version = await submitted(request, coach, outlineId)
    const returned = await reviewOutline(request, coordinator, outlineId, {
      decision: 'return',
      note: 'Add a cool-down',
      updatedAt: version,
    })
    expect(returned.body?.reviewStatus).toBe('returned')

    // --- The session starts: it reads as before and attendance is saved ---
    const sessionVersion = await startNow(request, club, session.id)
    // The session itself is unchanged (the coach's session page reads it through the attendance list below).
    const read = await getOccurrence(request, club.adminToken, session.id)
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    const list = await readAttendanceList(request, coach, session.id)
    expect(list.status, JSON.stringify(list.body)).toBe(200)
    const participant = family.elder.personId
    expect(rowOf(list.body ?? {}, participant)).toBeTruthy()
    const saved = await saveAttendanceList(
      request,
      coach,
      session.id,
      { entries: [{ personId: participant, actual: 'present' }] },
      sessionVersion,
    )
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect(rowOf(saved.body ?? {}, participant).actual).toBe('present')
    // The outline is still returned and still editable while the session runs.
    expect((await readOutline(request, coach, outlineId)).review.status).toBe('returned')
    expect((await editOutline(request, coach, outlineId, { equipment: 'Pachołki, 8 piłek' })).status).toBe(200)

    // --- 72 hours after the end: the lock refuses an edit whatever the status; the review still works ---
    await withClient((client) =>
      client.query(
        "update activities_occurrences set start_at = now() - interval '5 days', end_at = now() - interval '5 days' + interval '1 hour' where id = $1",
        [session.id],
      ),
    )
    const locked = await readOutline(request, coach, outlineId)
    expect(locked.locked).toBe(true)
    expect(locked.review.status).toBe('draft')
    const lockedVersion = await submitted(request, coach, outlineId)
    const refusedSubmitted = await editOutline(request, coach, outlineId, { goal: 'Po terminie' })
    expect(refusedSubmitted.status).toBe(409)
    const approved = await reviewOutline(request, coordinator, outlineId, {
      decision: 'approve',
      updatedAt: lockedVersion,
    })
    expect(approved.status, JSON.stringify(approved.body)).toBe(200)
    const after = await readOutline(request, coach, outlineId)
    expect(after.review.status).toBe('approved')
    expect(after.locked).toBe(true)
    const refused = await call(request, 'PUT', '/api/training/outlines', coach, {
      data: { id: outlineId, goal: 'Po terminie' },
      headers: { 'x-om-ext-optimistic-lock-expected-updated-at': after.updatedAt },
    })
    expect(refused.status, JSON.stringify(refused.body)).toBe(409)
    expect(refused.body?.code).toBe('outline_locked')
    // A repeated submit of the approved, locked outline changes nothing.
    expect((await submitOutline(request, coach, outlineId)).body?.reviewStatus).toBe('approved')
  } finally {
    await club.cleanup()
  }
})
