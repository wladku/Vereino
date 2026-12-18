import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { APP_ROOT, call, createClub, mercato } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { createSection } from '../_fixtures/disciplines'
import { createGroup } from '../_fixtures/groups'
import { ensureLibrary, outlineContent } from '../_fixtures/library'
import { uiText } from '../_fixtures/ui-text'

// Exercise library spec TEST-EX11 (REQ-EX09, DD-EX07; E52-S02, #1690): an exercise saved from an outline of a
// swimming section takes the swimming discipline and its tag lists — a swimming topic is accepted, a football one is
// refused 422 `exercise_tag_unknown` on `topics` — and the save dialog of a swimming outline offers the swimming
// topics and the swimming age categories, not the football ones. Phase 5 (E52-S06, #1738): the "Library" tab of the
// swimming outline's sheet finds the swimming starter set, and its swimming filters offer the swimming lists only.
test.describe.configure({ timeout: 360_000 })

const SWIMMING_STARTER = path.join(APP_ROOT, 'src', 'modules', 'training', 'data', 'starter', 'swimming.pl.json')

/** The name of one swimming starter exercise, read from the content file (the glide from the wall, a main part). */
function swimmingStarterName(key: string): string {
  const file = JSON.parse(readFileSync(SWIMMING_STARTER, 'utf8')) as { exercises: { key: string; name: string }[] }
  const found = file.exercises.find((entry) => entry.key === key)
  expect(found, key).toBeDefined()
  return String(found?.name)
}

test('TEST-EX11 a swimming outline saves exercises with the swimming tag lists', async ({ page, request }) => {
  test.setTimeout(360_000)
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

    // The swimming starter set, found in the sheet's "Library" tab with the swimming filters.
    ensureLibrary()
    mercato(['training', 'starter-sync', '--discipline', 'swimming'])
    await page.keyboard.press('Escape')
    await page.getByTestId('training-add-from-library-main').click()
    const sheet = page.getByRole('dialog')
    await sheet.getByRole('tab', { name: uiText('training.exercises.sheet.tabLibrary', { exact: true }) }).click()
    await sheet.getByText(uiText('training.exercises.filters.more', { exact: true })).click()
    await sheet.getByTestId('training-library-outline-discipline').selectOption('swimming')
    const topicFilter = sheet.getByTestId('training-library-outline-topic')
    await expect(topicFilter.locator('option[value="breathing"]')).toHaveCount(1)
    await expect(topicFilter.locator('option[value="shooting"]')).toHaveCount(0)
    const ageFilter = sheet.getByTestId('training-library-outline-age')
    await expect(ageFilter.locator('option[value="dzieci_9_10"]')).toHaveCount(1)
    await expect(ageFilter.locator('option[value="orlik"]')).toHaveCount(0)
    await topicFilter.selectOption('starts_turns')
    const glide = swimmingStarterName('sw-main-04')
    await sheet.getByTestId('training-library-outline-search').fill(glide)
    // Shared and starter exercises share one card (`training-library-shared-exercise`).
    const found = sheet.getByTestId('training-library-shared-exercise')
    await expect(found).toHaveCount(1)
    await expect(found.getByTestId('training-library-shared-exercise-name')).toHaveText(glide)
  } finally {
    await club.cleanup()
  }
})
