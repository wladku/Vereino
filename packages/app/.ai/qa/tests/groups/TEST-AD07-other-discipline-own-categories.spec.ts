import { expect, test } from '@playwright/test'
import { OPTIMISTIC_LOCK_HEADER, call, createClub } from '../_fixtures/club'
import {
  OTHER_LEVELS,
  ageCategories,
  createSection,
  dictionaryId,
  dictionaryKeys,
  levelOptions,
  sectionAgeCategoryOptions,
} from '../_fixtures/disciplines'
import { createGroup, getGroup, seedAgeCategories } from '../_fixtures/groups'

// Issue #1501 (any-discipline spec phase 1, TEST-AD07 categories part; REQ-AD06, Q-AD04): a section of the discipline
// "other" gives the club an empty `groups.age_categories.other` dictionary; the club administrator adds its own
// category with a range there, the section's groups pick it, and the football categories do not change.
test.describe.configure({ timeout: 180_000 })

test('TEST-AD07 a club adds its own age category to the "other" discipline', async ({ request }) => {
  const club = await createClub(request, 'test-ad07-other-discipline')
  try {
    const token = club.adminToken
    seedAgeCategories(club)
    const chess = await createSection(request, token, { name: 'Szachy Dev', discipline: 'other' })
    expect(await dictionaryKeys(request, token)).toContain('groups.age_categories.other')
    const empty = await ageCategories(request, token, 'other')
    expect(empty.status).toBe(200)
    expect(empty.body?.items).toEqual([])
    expect(empty.body?.disciplines).toEqual(['football', 'other'])

    const created = await call<{ entryId?: string; label?: string; uFrom?: number; uTo?: number | null }>(
      request,
      'POST',
      '/api/groups/age-categories',
      token,
      { data: { label: 'Dzieci 6–9', uFrom: 6, uTo: 9, discipline: 'other' } },
    )
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    expect(created.body).toMatchObject({ label: 'Dzieci 6–9', uFrom: 6, uTo: 9 })

    const other = await ageCategories(request, token, 'other')
    expect(other.body?.items.map((item) => [item.label, item.uFrom, item.uTo])).toEqual([['Dzieci 6–9', 6, 9]])
    expect((await ageCategories(request, token)).body?.items.map((item) => item.label)).not.toContain('Dzieci 6–9')

    const options = await sectionAgeCategoryOptions(request, token, chess)
    expect(options.body?.items.map((item) => item.label)).toEqual(['Dzieci 6–9'])
    const group = await createGroup(request, token, {
      sectionId: chess,
      name: 'Młodzi szachiści',
      kind: 'class_group',
      ageCategoryEntryId: created.body?.entryId,
    })
    expect((await getGroup(request, token, group)).body?.ageCategoryName).toBe('Dzieci 6–9')
  } finally {
    await club.cleanup()
  }
})

// Issue #1502 (any-discipline spec phase 2, TEST-AD07 levels part; REQ-AD06, Q-AD04): the "other" section seeds the
// levels Początkujący, Średniozaawansowany, Zaawansowany into `groups.levels.other`; the club administrator renames one
// and adds its own level there on the platform dictionaries routes, like any dictionary, and the section's groups pick
// it. The swimming levels and the football club side stay untouched.
test('TEST-AD07 a club edits the levels of the "other" discipline and its groups pick its own level', async ({
  request,
}) => {
  const club = await createClub(request, 'test-ad07-other-levels')
  try {
    const token = club.adminToken
    seedAgeCategories(club)
    const chess = await createSection(request, token, { name: 'Szachy Dev', discipline: 'other' })
    expect(await dictionaryKeys(request, token)).toContain('groups.levels.other')
    expect(await dictionaryKeys(request, token)).not.toContain('groups.levels.swimming')
    const seeded = await levelOptions(request, token, { discipline: 'other' })
    expect(seeded.body?.items.map((item) => item.label)).toEqual(OTHER_LEVELS)

    const dictionary = await dictionaryId(request, token, 'groups.levels.other')
    const added = await call<{ id?: string; label?: string }>(
      request,
      'POST',
      `/api/dictionaries/${dictionary}/entries`,
      token,
      { data: { value: 'mistrzowie', label: 'Mistrzowie' } },
    )
    expect(added.status, JSON.stringify(added.body)).toBe(201)
    const beginner = seeded.body?.items.find((item) => item.label === 'Początkujący')?.value
    const entries = await call<{ items?: { id: string; updatedAt?: string | null }[] }>(
      request,
      'GET',
      `/api/dictionaries/${dictionary}/entries`,
      token,
    )
    const lock = entries.body?.items?.find((item) => item.id === beginner)?.updatedAt
    const renamed = await call(request, 'PATCH', `/api/dictionaries/${dictionary}/entries/${String(beginner)}`, token, {
      data: { label: 'Debiutanci' },
      headers: lock ? { [OPTIMISTIC_LOCK_HEADER]: lock } : {},
    })
    expect(renamed.status, JSON.stringify(renamed.body)).toBe(200)

    const options = await levelOptions(request, token, { sectionId: chess })
    expect(options.body?.items.map((item) => item.label)).toEqual([
      'Debiutanci',
      'Średniozaawansowany',
      'Zaawansowany',
      'Mistrzowie',
    ])
    const group = await createGroup(request, token, {
      sectionId: chess,
      name: 'Arcymistrzowie',
      kind: 'class_group',
      levelEntryId: added.body?.id,
    })
    expect((await getGroup(request, token, group)).body).toMatchObject({
      levelEntryId: added.body?.id,
      levelName: 'Mistrzowie',
    })
  } finally {
    await club.cleanup()
  }
})
