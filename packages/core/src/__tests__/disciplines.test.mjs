import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DEFAULT_DISCIPLINE,
  DISCIPLINE_IDS,
  DISCIPLINE_TEMPLATES,
  FOOTBALL_AGE_CATEGORY_DICTIONARY_KEY,
  PZPN_AGE_CATEGORIES,
  ageCategoryDictionaryKey,
  ageCategoryDictionaryKeys,
  disciplineAllowsCategory,
  disciplineOfAgeCategoryKey,
  disciplineTemplate,
  isDisciplineId,
  disciplineOfLevelKey,
  disciplinesWithLevels,
  levelDictionaryKey,
  levelDictionaryKeys,
} from '../disciplines.ts'

test('the catalogue holds football, swimming and other, football by default', () => {
  assert.deepEqual([...DISCIPLINE_IDS], ['football', 'swimming', 'other'])
  assert.equal(DEFAULT_DISCIPLINE, 'football')
  for (const id of DISCIPLINE_IDS) assert.equal(DISCIPLINE_TEMPLATES[id].id, id)
})

test('the football template is the PZPN list, unchanged, on teams only', () => {
  const football = DISCIPLINE_TEMPLATES.football
  assert.equal(football.ageCategories, PZPN_AGE_CATEGORIES)
  assert.deepEqual(
    PZPN_AGE_CATEGORIES.map((category) => [category.value, category.label, category.range.uFrom, category.range.uTo]),
    [
      ['kids', 'Kids (U4–U5)', 4, 5],
      ['skrzat', 'Skrzat (U6–U7)', 6, 7],
      ['zak', 'Żak (U8–U9)', 8, 9],
      ['orlik', 'Orlik (U10–U11)', 10, 11],
      ['mlodzik', 'Młodzik (U12–U13)', 12, 13],
      ['trampkarz', 'Trampkarz (U14–U15)', 14, 15],
      ['junior_mlodszy', 'Junior młodszy (U16–U17)', 16, 17],
      ['junior_starszy', 'Junior starszy (U18–U19)', 18, 19],
      ['senior', 'Senior', 20, null],
    ],
  )
  assert.deepEqual([...football.categoryGroupKinds], ['team'])
  assert.deepEqual([...football.levels], [])
  assert.deepEqual([...football.eventTypes], ['training', 'match', 'sparring', 'tournament', 'camp', 'other'])
  assert.equal(football.pzpnFeatures, true)
})

test('swimming and other carry categories on both kinds and have levels; other starts without categories', () => {
  const swimming = DISCIPLINE_TEMPLATES.swimming
  assert.deepEqual(
    swimming.ageCategories.map((category) => category.label),
    ['Dzieci do 8 lat', 'Dzieci 9–10', 'Młodzicy 11–12', 'Juniorzy młodsi 13–14', 'Juniorzy 15–18', 'Dorośli'],
  )
  assert.deepEqual(swimming.ageCategories.at(-1)?.range, { uFrom: 19, uTo: null })
  for (const category of swimming.ageCategories) {
    assert.ok(category.range.uFrom >= 1)
    assert.ok(category.range.uTo === null || category.range.uTo >= category.range.uFrom)
  }
  assert.equal(swimming.levels[0]?.label, 'Oswajanie z wodą')
  assert.equal(swimming.levels.length, 5)
  assert.equal(swimming.pzpnFeatures, false)
  assert.ok(swimming.eventTypes.includes('competition'))
  const other = DISCIPLINE_TEMPLATES.other
  assert.deepEqual([...other.ageCategories], [])
  assert.deepEqual(
    other.levels.map((level) => level.label),
    ['Początkujący', 'Średniozaawansowany', 'Zaawansowany'],
  )
  for (const id of ['swimming', 'other']) {
    assert.deepEqual([...DISCIPLINE_TEMPLATES[id].categoryGroupKinds], ['team', 'class_group'])
  }
  for (const id of DISCIPLINE_IDS) {
    const values = DISCIPLINE_TEMPLATES[id].ageCategories.map((category) => category.value)
    assert.equal(new Set(values).size, values.length)
  }
})

test('isDisciplineId accepts only catalogue ids', () => {
  assert.equal(isDisciplineId('swimming'), true)
  assert.equal(isDisciplineId('chess'), false)
  assert.equal(isDisciplineId(null), false)
  assert.equal(isDisciplineId(3), false)
})

test('disciplineTemplate falls back to football for an unknown or missing id', () => {
  assert.equal(disciplineTemplate('swimming').id, 'swimming')
  assert.equal(disciplineTemplate('chess').id, 'football')
  assert.equal(disciplineTemplate(null).id, 'football')
  assert.equal(disciplineTemplate(undefined).id, 'football')
})

test('dictionary keys: football keeps the club key, the others get a suffix', () => {
  assert.equal(FOOTBALL_AGE_CATEGORY_DICTIONARY_KEY, 'groups.age_categories')
  assert.equal(ageCategoryDictionaryKey('football'), 'groups.age_categories')
  assert.equal(ageCategoryDictionaryKey('swimming'), 'groups.age_categories.swimming')
  assert.deepEqual(ageCategoryDictionaryKeys(), [
    'groups.age_categories',
    'groups.age_categories.swimming',
    'groups.age_categories.other',
  ])
  assert.equal(disciplineOfAgeCategoryKey('groups.age_categories.other'), 'other')
  assert.equal(disciplineOfAgeCategoryKey('groups.age_categories'), 'football')
  assert.equal(disciplineOfAgeCategoryKey('groups.levels.other'), null)
  assert.equal(levelDictionaryKey('swimming'), 'groups.levels.swimming')
  // The platform's dictionary key format.
  for (const key of [...ageCategoryDictionaryKeys(), levelDictionaryKey('other')]) {
    assert.match(key, /^[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9][a-z0-9_-]*)*$/)
  }
})

test('level dictionaries exist only for disciplines with levels (phase 2, #1502)', () => {
  assert.deepEqual(disciplinesWithLevels(), ['swimming', 'other'])
  assert.deepEqual(levelDictionaryKeys(), ['groups.levels.swimming', 'groups.levels.other'])
  assert.equal(disciplineOfLevelKey('groups.levels.swimming'), 'swimming')
  assert.equal(disciplineOfLevelKey('groups.levels.other'), 'other')
  // Football has no levels, so its key is no level dictionary of the catalogue.
  assert.equal(disciplineOfLevelKey('groups.levels.football'), null)
  assert.equal(disciplineOfLevelKey('groups.age_categories.swimming'), null)
})

test('disciplineAllowsCategory follows the template group kinds', () => {
  assert.equal(disciplineAllowsCategory('football', 'team'), true)
  assert.equal(disciplineAllowsCategory('football', 'class_group'), false)
  assert.equal(disciplineAllowsCategory('swimming', 'class_group'), true)
  assert.equal(disciplineAllowsCategory('other', 'team'), true)
})
