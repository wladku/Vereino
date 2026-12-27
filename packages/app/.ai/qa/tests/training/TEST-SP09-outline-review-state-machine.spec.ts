import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { readNotifications } from '../_fixtures/activities'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { outlineContent } from '../_fixtures/inspection'
import { readOutline, reviewOutline, seedReviewSession, submitOutline, submitted } from '../_fixtures/review'
import { uiText } from '../_fixtures/ui-text'

// Season plan and inspection pack spec TEST-SP09 (*Outline review*: the state machine and its codes; scenarios "Return
// with a note" and "Unattached outline"; #2028). The coach of Żaki writes the outline of a training: a draft. Submitting
// makes it `submitted` (a second submit changes nothing); the academy coordinator's review needs the `updatedAt` read,
// answers 422 `note_required` for a return without a note and `note_too_long` for a note over 1000 characters, then
// returns it with "Add a cool-down": `returned`, the note on the outline, an in-app notice to the coach linking to it.
// A review of an outline that is not submitted answers 409 `outline_not_submitted`; resubmitted, it is approved. An own
// outline attached to no session or activity answers 409 `outline_not_attached`. On a 375 px phone the coordinator
// returns an outline from the review list (the note is needed first) and the coach reads the note and submits again;
// the review list passes axe in both languages.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SP09 an outline moves draft → submitted → returned or approved, with the stable codes', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sp09')
  try {
    const { family, outlineId } = await seedReviewSession(request, club)
    const coach = family.coach.token
    let coordinator = family.academyCoordinator.token

    // --- A new outline is a draft; submitting it twice changes it once ---
    expect((await readOutline(request, coach, outlineId)).review).toEqual({
      status: 'draft',
      note: null,
      reviewedAt: null,
      reviewerName: null,
    })
    const version = await submitted(request, coach, outlineId)
    const again = await submitOutline(request, coach, outlineId)
    expect(again.status, JSON.stringify(again.body)).toBe(200)
    expect(again.body).toEqual({ id: outlineId, updatedAt: version, reviewStatus: 'submitted' })

    // --- The review's codes ---
    const noNote = await reviewOutline(request, coordinator, outlineId, { decision: 'return', updatedAt: version })
    expect(noNote.status, JSON.stringify(noNote.body)).toBe(422)
    expect(noNote.body?.code).toBe('note_required')
    const blank = await reviewOutline(request, coordinator, outlineId, {
      decision: 'return',
      note: '   ',
      updatedAt: version,
    })
    expect(blank.body?.code).toBe('note_required')
    const long = await reviewOutline(request, coordinator, outlineId, {
      decision: 'return',
      note: 'x'.repeat(1001),
      updatedAt: version,
    })
    expect(long.status, JSON.stringify(long.body)).toBe(422)
    expect(long.body?.code).toBe('note_too_long')
    const noVersion = await call(request, 'POST', `/api/training/outlines/${outlineId}/review`, coordinator, {
      data: { decision: 'approve' },
    })
    expect(noVersion.status, JSON.stringify(noVersion.body)).toBe(400)

    // --- Return with a note: the status, the note on the outline and the coach's notice ---
    const returned = await reviewOutline(request, coordinator, outlineId, {
      decision: 'return',
      note: 'Add a cool-down',
      updatedAt: version,
    })
    expect(returned.status, JSON.stringify(returned.body)).toBe(200)
    expect(returned.body?.reviewStatus).toBe('returned')
    const read = await readOutline(request, coach, outlineId)
    expect(read.review.status).toBe('returned')
    expect(read.review.note).toBe('Add a cool-down')
    expect(read.review.reviewedAt).toBeTruthy()
    expect(read.review.reviewerName).toBeTruthy()
    await expect
      .poll(
        async () =>
          (await readNotifications(request, coach)).filter(
            (item) => item.type === 'training.outline_returned' && item.sourceEntityId === outlineId,
          ).length,
        { timeout: 60_000 },
      )
      .toBe(1)
    const notice = (await readNotifications(request, coach)).find((item) => item.type === 'training.outline_returned')
    expect(notice?.linkHref).toBe(`/club/training/outlines/${outlineId}`)

    // --- A review of an outline that is not submitted: 409 ---
    const notSubmitted = await reviewOutline(request, coordinator, outlineId, {
      decision: 'approve',
      updatedAt: read.updatedAt,
    })
    expect(notSubmitted.status, JSON.stringify(notSubmitted.body)).toBe(409)
    expect(notSubmitted.body?.code).toBe('outline_not_submitted')

    // --- Resubmitted after the return, then approved (a note is optional) ---
    const second = await submitted(request, coach, outlineId)
    const approved = await reviewOutline(request, coordinator, outlineId, { decision: 'approve', updatedAt: second })
    expect(approved.status, JSON.stringify(approved.body)).toBe(200)
    expect(approved.body?.reviewStatus).toBe('approved')
    expect((await readOutline(request, coach, outlineId)).review.note).toBeNull()
    // An approved outline submitted again stays approved.
    const resubmit = await submitOutline(request, coach, outlineId)
    expect(resubmit.body?.reviewStatus).toBe('approved')
    // An approval sends no notice.
    expect(
      (await readNotifications(request, coach)).filter((item) => item.type === 'training.outline_returned'),
    ).toHaveLength(1)

    // --- An outline attached to no session and no activity: 409 `outline_not_attached` ---
    const own = await call<{ id: string }>(request, 'POST', '/api/training/outlines', coach, {
      data: outlineContent('Mój konspekt'),
    })
    expect(own.status, JSON.stringify(own.body)).toBe(201)
    const unattached = await submitOutline(request, coach, String(own.body?.id))
    expect(unattached.status, JSON.stringify(unattached.body)).toBe(409)
    expect(unattached.body?.code).toBe('outline_not_attached')

    // --- The phone: the coordinator returns a submitted outline from the review list ---
    const phone = await seedReviewSession(request, club, { family, daysAhead: 6, topic: 'Gra 4×4 – pressing' })
    await submitted(request, coach, phone.outlineId)
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    const coordinatorPassword = await signInBrowser(
      page,
      request,
      club,
      family.academyCoordinator.userId,
      family.academyCoordinator.email,
    )
    coordinator = await getAuthToken(request, family.academyCoordinator.email, coordinatorPassword)
    await page.goto('/club/training/outlines')
    await page.getByTestId('training-review-link').click()
    await expect(page).toHaveURL(/\/club\/training\/review$/)
    const card = page.locator(`[data-testid="training-review-card"][data-outline-id="${phone.outlineId}"]`)
    await expect(card).toBeVisible()
    await expect(page.getByTestId('training-review-card')).toHaveCount(1)
    await card.getByTestId('training-review-return').click()
    await expect(card.getByTestId('training-review-note-error')).toBeVisible()
    await expect(card.getByTestId('training-review-note-input')).toHaveAttribute('aria-invalid', 'true')
    await expect(card.getByTestId('training-review-note-input')).toBeFocused()
    await card.getByTestId('training-review-note-input').fill('Dodaj część końcową')
    await expect(card.getByTestId('training-review-note-error')).toHaveCount(0)
    await card.getByTestId('training-review-return').click()
    await expect(page.getByTestId('training-review-empty')).toBeVisible()
    await page.getByTestId('training-review-status-returned').click()
    await expect(page.getByTestId('training-review-card')).toHaveCount(1)
    await expect(page.getByTestId('training-review-status')).toHaveAttribute('data-review-status', 'returned')
    expect((await readOutline(request, coordinator, phone.outlineId)).review.note).toBe('Dodaj część końcową')

    // The review list passes axe in both languages and fits a 320 px phone.
    await prepareForAccessibilityScan(page)
    const third = await seedReviewSession(request, club, { family, daysAhead: 8, topic: 'Strzały z dystansu' })
    await submitted(request, coach, third.outlineId)
    const ready = async () => {
      await expect(page.getByTestId('training-review-card')).toHaveCount(1)
      await expect(page.getByTestId('training-review-approve')).toBeVisible()
    }
    for (const locale of ['en', 'pl'] as const) {
      await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
      await page.goto('/club/training/review')
      expect(await scanInColorSchemes(page, testInfo, `/club/training/review (${locale})`, ready)).toEqual({})
      await page.emulateMedia({ colorScheme: 'light' })
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
    }

    // --- The coach reads the note on the outline page and submits again ---
    const coachPassword = await switchBrowserUser(page, request, club, family.coach.userId, family.coach.email)
    const coachToken = await getAuthToken(request, family.coach.email, coachPassword)
    await page.goto(`/club/training/outlines/${phone.outlineId}`)
    const panel = page.getByTestId('training-review-panel')
    await expect(panel.getByTestId('training-review-status')).toHaveAttribute('data-review-status', 'returned')
    await expect(panel.getByTestId('training-review-note')).toContainText('Dodaj część końcową')
    await panel.getByTestId('training-review-submit').click()
    await expect(panel.getByTestId('training-review-status')).toHaveAttribute('data-review-status', 'submitted')
    await expect(panel.getByTestId('training-review-submit')).toHaveCount(0)
    await expect(panel).toContainText(uiText('training.review.explain.submitted'))
    // A coach without `training.outlines.review` sees no link to the review list and gets 403 on its route.
    await page.goto('/club/training/outlines')
    await expect(page.getByTestId('training-outline-new')).toBeVisible()
    await expect(page.getByTestId('training-review-link')).toHaveCount(0)
    const refused = await reviewOutline(request, coachToken, third.outlineId, {
      decision: 'approve',
      updatedAt: (await readOutline(request, coachToken, third.outlineId)).updatedAt,
    })
    expect(refused.status, JSON.stringify(refused.body)).toBe(403)
  } finally {
    await club.cleanup()
  }
})
