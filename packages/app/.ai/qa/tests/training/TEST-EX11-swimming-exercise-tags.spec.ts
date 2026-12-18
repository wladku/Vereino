import { expect, test } from '@playwright/test'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { createSection } from '../_fixtures/disciplines'
import { createGroup } from '../_fixtures/groups'
import { outlineContent } from '../_fixtures/library'
import { uiText } from '../_fixtures/ui-text'

// Exercise library spec TEST-EX11 (REQ-EX09, DD-EX07; E52-S02, #1690): an exercise saved from an outline of a
// swimming section takes the swimming discipline and its tag lists — a swimming topic is accepted, a football one is
// refused 422 `exercise_tag_unknown` on `topics` — and the save dialog of a swimming outline offers the swimming
// topics and the swimming age categories, not the football ones.
test.describe.configure({ timeout: 240_000 })

test('TEST-EX11 a swimming outline saves exercises with the swimming tag lists', async ({ page, request }) => {
  test.setTimeout(240_000)
  const club = await createClub(request, 'test-ex11')
  try {
    const admin = club.adminToken
    const pool = await createSection(request, admin, { name: 'Basen', discipline: 'swimming' })
    const group = await createGroup(request, admin, { sectionId: pool, name: 'Delfiny', kind: 'class_group' })
    const outline = await call<{ id: string }>(request, 'POST', '/api/training/outlines', admin, {
      data: { ...outlineContent('Oswajanie z wodą'), groupId: group },
    })
    expect(outline.status, JSON.stringify(outline.body)).toBe(201)
    const outlineId = String(outline.body?.id)
    const fromOutline = { outlineId, part: 'main', index: 0 }

    const football = await call<{ code?: string; field?: string }>(request, 'POST', '/api/training/exercises', admin, {
      data: { name: 'Strzały', minutes: 10, parts: ['main'], topics: ['shooting'], fromOutline },
    })
    expect(football.status, JSON.stringify(football.body)).toBe(422)
    expect(football.body?.code).toBe('exercise_tag_unknown')
    const swimming = await call<{ id: string }>(request, 'POST', '/api/training/exercises', admin, {
      data: {
        name: 'Gwiazda na wodzie',
        minutes: 10,
        parts: ['main'],
        topics: ['floating'],
        equipment: ['noodles'],
        // The chosen discipline gives way to the section's.
        discipline: 'football',
        fromOutline,
      },
    })
    expect(swimming.status, JSON.stringify(swimming.body)).toBe(201)
    const saved = await call<{ discipline: string; sectionId: string }>(
      request,
      'GET',
      `/api/training/exercises/${String(swimming.body?.id)}`,
      admin,
    )
    expect(saved.body).toMatchObject({ discipline: 'swimming', sectionId: pool })
    const bySwimming = await call<{ items: { id: string }[] }>(
      request,
      'GET',
      '/api/training/exercises?discipline=swimming&topic=floating',
      admin,
    )
    expect(bySwimming.body?.items.map((item) => item.id)).toEqual([swimming.body?.id])

    // The save dialog of the swimming outline offers the swimming lists.
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    await page.goto(`/club/training/outlines/${outlineId}`)
    await page.getByTestId('training-part-main').getByTestId('training-exercise-save-to-library').click()
    const form = page.getByTestId('training-save-exercise-form')
    const topics = form.getByTestId('training-exercise-form-topics')
    await expect(
      topics.getByText(uiText('training.exerciseTags.swimming.topics.breathing', { exact: true })),
    ).toBeVisible()
    await expect(topics.locator('input[data-value="shooting"]')).toHaveCount(0)
    await expect(form.getByTestId('training-exercise-form-discipline')).toHaveCount(0)
    const ages = form.getByTestId('training-exercise-form-ages')
    await expect(ages.locator('input[data-value="dzieci_9_10"]')).toHaveCount(1)
    await expect(ages.locator('input[data-value="orlik"]')).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
