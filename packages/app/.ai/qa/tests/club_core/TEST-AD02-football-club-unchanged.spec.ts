import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import {
  PZPN_LABELS,
  ageCategories,
  createSection,
  dictionaryKeys,
  getSection,
  sectionAgeCategoryOptions,
} from '../_fixtures/disciplines'
import { createGroup, postGroup, seedAgeCategories } from '../_fixtures/groups'

// Issue #1501 (any-discipline spec phase 1, TEST-AD02 regression; REQ-AD01, REQ-AD03): an existing football club after
// the release. Its sections read football; the age category list, the picker without a section and with a football
// section answer the PZPN dictionary as before (only `discipline`, `groupKinds` and `disciplines` are added); no
// dictionary of another discipline appears; a category stays team-only (422 on a class group).
test.describe.configure({ timeout: 180_000 })

test('TEST-AD02 a football club sees its sections, categories and pickers exactly as before', async ({ request }) => {
  const club = await createClub(request, 'test-ad02-football-unchanged')
  try {
    const token = club.adminToken
    expect(seedAgeCategories(club)).toEqual({ created: true })
    const academy = await createSection(request, token, { name: 'Akademia Dev' })
    expect((await getSection(request, token, academy))?.discipline).toBe('football')

    const list = await ageCategories(request, token)
    expect(list.status).toBe(200)
    expect(list.body?.items.map((item) => item.label)).toEqual(PZPN_LABELS)
    expect(list.body?.items.map((item) => item.value)).toEqual([
      'kids',
      'skrzat',
      'zak',
      'orlik',
      'mlodzik',
      'trampkarz',
      'junior_mlodszy',
      'junior_starszy',
      'senior',
    ])
    expect(list.body?.disciplines).toEqual(['football'])

    const withoutSection = await sectionAgeCategoryOptions(request, token)
    expect(withoutSection.status).toBe(200)
    expect(withoutSection.body?.items.map((item) => item.label)).toEqual(PZPN_LABELS)
    expect(withoutSection.body?.discipline).toBe('football')
    expect(withoutSection.body?.groupKinds).toEqual(['team'])
    const withSection = await sectionAgeCategoryOptions(request, token, academy)
    expect(withSection.body).toEqual(withoutSection.body)

    // Teams carry a PZPN category; a class group still refuses one with the same 422 as before.
    const orlik = String(withoutSection.body?.items.find((item) => item.value === 'orlik')?.id)
    await createGroup(request, token, {
      sectionId: academy,
      name: 'Orliki Dev',
      kind: 'team',
      ageCategoryEntryId: orlik,
    })
    const classGroup = await postGroup(request, token, {
      sectionId: academy,
      name: 'Zajęcia ogólnorozwojowe',
      kind: 'class_group',
      ageCategoryEntryId: orlik,
    })
    expect(classGroup.status).toBe(422)
    expect(classGroup.body?.code).toBe('group_team_fields_on_class_group')
    expect(classGroup.body?.fields).toEqual(['ageCategoryEntryId'])

    expect((await dictionaryKeys(request, token)).filter((key) => key.startsWith('groups.'))).toEqual([
      'groups.age_categories',
    ])
  } finally {
    await club.cleanup()
  }
})
