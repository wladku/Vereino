import { expect, test } from '@playwright/test'
import { call, createClub } from '../_fixtures/club'
import { readOutline, reviewOutline, seedReviewSession, submitOutline, submitted } from '../_fixtures/review'

// Season plan and inspection pack spec TEST-SP12 (*Outline review*: who submits and who reviews, design choices 5 and 6;
// #2028). Anyone who may edit the outline submits it: the coach who wrote it and the coordinator of its section; the
// pool instructor, who may not, gets 404 `outline_not_in_scope`. A coordinator of the outline's section and the club
// administrator review it; the pool coordinator gets 404 `outline_not_in_scope`, the coach (no
// `training.outlines.review`) 403, a guardian (no `training.outlines.write`) 403 for a submit. The review list
// (`view=review`) shows each reviewer the submitted, approved and returned outlines of their sections only, never a
// draft; an unknown outline answers 404 like one out of reach.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type Listed = { items?: { id: string; reviewStatus: string }[]; total?: number }

test('TEST-SP12 the review follows the section: who may submit, who may review, what the review list shows', async ({
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sp12')
  try {
    const { family, outlineId } = await seedReviewSession(request, club)
    const coach = family.coach.token
    const academy = family.academyCoordinator.token
    const pool = family.poolCoordinator.token
    const reviewList = async (token: string, query = '') => {
      const listed = await call<Listed>(request, 'GET', `/api/training/outlines?view=review${query}`, token)
      expect(listed.status, JSON.stringify(listed.body)).toBe(200)
      return (listed.body?.items ?? []).map((item) => item.id)
    }

    // --- A draft is in nobody's review list ---
    expect(await reviewList(academy)).toEqual([])
    expect(await reviewList(club.adminToken, '&reviewStatus=draft')).toEqual([])

    // --- Who may submit ---
    const instructor = await submitOutline(request, family.instructor.token, outlineId)
    expect(instructor.status, JSON.stringify(instructor.body)).toBe(404)
    expect(instructor.body?.code).toBe('outline_not_in_scope')
    const guardian = await submitOutline(request, family.guardian.token, outlineId)
    expect(guardian.status, JSON.stringify(guardian.body)).toBe(403)
    // The coordinator of the section may edit the coach's outline, so may submit it.
    const version = await submitted(request, academy, outlineId)

    // --- The review list of each reviewer ---
    expect(await reviewList(academy)).toEqual([outlineId])
    expect(await reviewList(club.adminToken)).toEqual([outlineId])
    expect(await reviewList(pool)).toEqual([])
    // A coach coordinates nothing: their review list is empty even for their own submitted outline.
    expect(await reviewList(coach)).toEqual([])
    // The ordinary list filters by status for the coach.
    const coachSubmitted = await call<Listed>(request, 'GET', '/api/training/outlines?reviewStatus=submitted', coach)
    expect(coachSubmitted.body?.items?.map((item) => item.id)).toEqual([outlineId])

    // --- Who may review ---
    const poolReview = await reviewOutline(request, pool, outlineId, { decision: 'approve', updatedAt: version })
    expect(poolReview.status, JSON.stringify(poolReview.body)).toBe(404)
    expect(poolReview.body?.code).toBe('outline_not_in_scope')
    const coachReview = await reviewOutline(request, coach, outlineId, { decision: 'approve', updatedAt: version })
    expect(coachReview.status, JSON.stringify(coachReview.body)).toBe(403)
    const unknown = await reviewOutline(request, academy, '00000000-0000-4000-8000-000000000000', {
      decision: 'approve',
      updatedAt: version,
    })
    expect(unknown.status).toBe(404)
    expect(unknown.body?.code).toBe('outline_not_in_scope')
    expect((await readOutline(request, coach, outlineId)).review.status).toBe('submitted')

    // The coordinator of the section returns it; the administrator approves it after the resubmit.
    const returned = await reviewOutline(request, academy, outlineId, {
      decision: 'return',
      note: 'Więcej gier',
      updatedAt: version,
    })
    expect(returned.status, JSON.stringify(returned.body)).toBe(200)
    expect(await reviewList(academy, '&reviewStatus=returned')).toEqual([outlineId])
    expect(await reviewList(academy, '&reviewStatus=submitted')).toEqual([])
    const again = await submitted(request, coach, outlineId)
    const admin = await reviewOutline(request, club.adminToken, outlineId, { decision: 'approve', updatedAt: again })
    expect(admin.status, JSON.stringify(admin.body)).toBe(200)
    expect(await reviewList(academy, '&reviewStatus=approved')).toEqual([outlineId])
    expect(await reviewList(pool, '&reviewStatus=approved')).toEqual([])
  } finally {
    await club.cleanup()
  }
})
