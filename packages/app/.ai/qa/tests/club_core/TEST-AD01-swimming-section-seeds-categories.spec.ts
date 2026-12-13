import { expect, test } from '@playwright/test'
import { call, createClub } from '../_fixtures/club'
import {
  PZPN_LABELS,
  SWIMMING_LABELS,
  ageCategories,
  createSection,
  dictionaryKeys,
  getSection,
} from '../_fixtures/disciplines'
import { seedAgeCategories } from '../_fixtures/groups'

// Issue #1501 (any-discipline spec phase 1, TEST-AD01; REQ-AD01, REQ-AD02): a section has a discipline (football by
// default); the club's first swimming section seeds the swimming age categories with their "U" ranges in the same
// command, the football dictionary stays as it was, and a second swimming section seeds nothing new. An unknown
// discipline answers 422.
test.describe.configure({ timeout: 180_000 })

test('TEST-AD01 a swimming section seeds the swimming age categories once and leaves football untouched', async ({
  request,
}) => {
  const club = await createClub(request, 'test-ad01-swimming-section')
  try {
    const token = club.adminToken
    expect(seedAgeCategories(club)).toEqual({ created: true })
    const footballBefore = await ageCategories(request, token)
    expect(footballBefore.status).toBe(200)
    expect(footballBefore.body?.items.map((item) => item.label)).toEqual(PZPN_LABELS)
    expect(footballBefore.body?.disciplines).toEqual(['football'])

    // A section created without a discipline is football; nothing is seeded for it.
    const academy = await createSection(request, token, { name: 'Akademia Dev' })
    expect((await getSection(request, token, academy))?.discipline).toBe('football')
    expect((await dictionaryKeys(request, token)).filter((key) => key.startsWith('groups.'))).toEqual([
      'groups.age_categories',
    ])

    // The first swimming section seeds "Kategorie wiekowe — pływanie" with its ranges.
    const pool = await createSection(request, token, { name: 'Basen', discipline: 'swimming' })
    expect((await getSection(request, token, pool))?.discipline).toBe('swimming')
    const swimming = await ageCategories(request, token, 'swimming')
    expect(swimming.status).toBe(200)
    expect(swimming.body?.items.map((item) => item.label)).toEqual(SWIMMING_LABELS)
    expect(swimming.body?.items.map((item) => [item.uFrom, item.uTo])).toEqual([
      [1, 8],
      [9, 10],
      [11, 12],
      [13, 14],
      [15, 18],
      [19, null],
    ])
    expect(swimming.body?.disciplines).toEqual(['football', 'swimming'])
    expect((await dictionaryKeys(request, token)).filter((key) => key.startsWith('groups.'))).toEqual([
      'groups.age_categories',
      'groups.age_categories.swimming',
      // Phase 2 (#1502): the swimming levels come with the first swimming section.
      'groups.levels.swimming',
    ])

    // Football is untouched: the same entries with the same ids and ranges.
    const footballAfter = await ageCategories(request, token)
    expect(footballAfter.body?.items).toEqual(footballBefore.body?.items)

    // A second swimming section shares the club's swimming categories: nothing new is seeded.
    await createSection(request, token, { name: 'Basen — sekcja sportowa', discipline: 'swimming' })
    const swimmingAgain = await ageCategories(request, token, 'swimming')
    expect(swimmingAgain.body?.items.map((item) => item.entryId)).toEqual(
      swimming.body?.items.map((item) => item.entryId),
    )

    // An id outside the catalogue answers 422 at the field, and so does an unknown discipline of the list.
    const chess = await call<{ code?: string; fieldErrors?: Record<string, string> }>(
      request,
      'POST',
      '/api/club_core/sections',
      token,
      { data: { name: 'Szachy', discipline: 'chess' } },
    )
    expect(chess.status).toBe(422)
    expect(chess.body?.code).toBe('section_discipline_unknown')
    expect(Object.keys(chess.body?.fieldErrors ?? {})).toEqual(['discipline'])
    const unknownList = await ageCategories(request, token, 'chess')
    expect(unknownList.status).toBe(422)
    expect(unknownList.body?.code).toBe('age_category_discipline_unknown')
  } finally {
    await club.cleanup()
  }
})
