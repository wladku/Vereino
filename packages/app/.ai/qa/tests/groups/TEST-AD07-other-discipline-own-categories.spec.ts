import { expect, test } from '@playwright/test'
import { call, createClub } from '../_fixtures/club'
import { ageCategories, createSection, dictionaryKeys, sectionAgeCategoryOptions } from '../_fixtures/disciplines'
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
