import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { addDays, createActivity, getActivity, safeDay, updateActivity, weekdayOf } from '../_fixtures/activities'
import { familyFor, sessionsOf } from '../_fixtures/attendance'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { outlineContent } from '../_fixtures/inspection'
import { readOutline, reviewOutline, seedReviewSession, submitted, type OutlineRead } from '../_fixtures/review'

// Outline review edge cases after #2038 (#2042; season plan and inspection pack spec phase 3):
// 1. A coach submits an unchanged copy of a series outline; the session is then removed. The submit moved the copy's
//    `updatedAt`, so the sync keeps it detached (as the series author's own outline) — and now sets it back to draft:
//    it leaves the coordinator's review list.
// 2. A review of an outline attached to nothing answers 409 `outline_not_attached`.
// 3. On the outline page, "Submit for review" waits while the editor holds unsaved changes and says why; once saved,
//    the button is back.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type Listed = { items?: Array<{ id: string }> }

test('ISSUE-2042 a detached copy leaves review, and submit waits for unsaved edits', async ({ request, page }) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-2042')
  try {
    const family = await familyFor(request, club)
    const coach = family.coach.token
    const coordinator = family.academyCoordinator.token

    // --- A weekly series of two sessions with a series outline: each session gets a copy ---
    const first = safeDay(undefined, 3)
    const activity = await createActivity(request, club.adminToken, {
      groupId: family.zaki,
      name: 'Trening Żaków',
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(first)};UNTIL=${addDays(first, 7).replace(/-/g, '')}`,
      startsOn: first,
      startTime: '17:00',
      endTime: '18:00',
    })
    const sessions = await sessionsOf(request, club, activity.id)
    expect(sessions).toHaveLength(2)
    const last = sessions[1]
    const series = await call<{ id: string }>(request, 'POST', '/api/training/outlines', coordinator, {
      data: { ...outlineContent('Rondo – cykl'), activityId: activity.id },
    })
    expect(series.status, JSON.stringify(series.body)).toBe(201)
    const listed = await call<Listed>(request, 'GET', `/api/training/outlines?occurrenceId=${last.id}`, coach)
    const copyId = String(listed.body?.items?.[0]?.id)

    // --- The coach submits the unchanged copy: it is on the coordinator's review list ---
    // A copy counts as unedited while `updatedAt` is within a second of `createdAt` (`isUneditedCopy`): submit later.
    await new Promise((resolve) => setTimeout(resolve, 1_500))
    await submitted(request, coach, copyId)
    const reviewList = async () =>
      (await call<Listed>(request, 'GET', '/api/training/outlines?view=review', coordinator)).body?.items?.map(
        (item) => item.id,
      ) ?? []
    expect(await reviewList()).toContain(copyId)

    // --- The series loses its last week: the copy is kept detached, as a draft, and leaves the review list ---
    const before = await getActivity(request, club.adminToken, activity.id)
    const shortened = await updateActivity(
      request,
      club.adminToken,
      { id: activity.id, endsOn: first },
      before.body?.updatedAt,
    )
    expect(shortened.status, JSON.stringify(shortened.body)).toBe(200)
    // A copy is authored like its series outline: detached, it is the coordinator's own outline.
    await expect
      .poll(async () => (await readOutline(request, coordinator, copyId)).occurrenceId, { timeout: 60_000 })
      .toBeNull()
    const detached: OutlineRead = await readOutline(request, coordinator, copyId)
    expect(detached.review.status).toBe('draft')
    expect(await reviewList()).not.toContain(copyId)

    // --- A review of the detached outline answers 409 `outline_not_attached` ---
    const refused = await reviewOutline(request, coordinator, copyId, {
      decision: 'approve',
      updatedAt: detached.updatedAt,
    })
    expect(refused.status, JSON.stringify(refused.body)).toBe(409)
    expect(refused.body?.code).toBe('outline_not_attached')

    // --- The outline page: "Submit for review" waits while the form holds unsaved changes ---
    const own = await seedReviewSession(request, club, { family, daysAhead: 5, topic: 'Gra 2×2' })
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    const password = await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    const coachToken = await getAuthToken(request, family.coach.email, password)
    await page.goto(`/club/training/outlines/${own.outlineId}`)
    const panel = page.getByTestId('training-review-panel')
    const submit = panel.getByTestId('training-review-submit')
    await expect(submit).toBeEnabled()
    await expect(panel.getByTestId('training-review-unsaved')).toHaveCount(0)
    await page.getByTestId('training-outline-topic').fill('Gra 2×2 – zmiana')
    await expect(submit).toBeDisabled()
    await expect(panel.getByTestId('training-review-unsaved')).toBeVisible()
    await page.getByTestId('training-outline-save').click()
    await expect(page.getByTestId('training-outline-title')).toHaveText('Gra 2×2 – zmiana')
    await expect(submit).toBeEnabled()
    await expect(panel.getByTestId('training-review-unsaved')).toHaveCount(0)
    await submit.click()
    await expect(panel.getByTestId('training-review-status')).toHaveAttribute('data-review-status', 'submitted')
    expect((await readOutline(request, coachToken, own.outlineId)).topic).toBe('Gra 2×2 – zmiana')
  } finally {
    await club.cleanup()
  }
})
