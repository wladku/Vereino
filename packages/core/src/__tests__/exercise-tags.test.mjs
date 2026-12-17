import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DISCIPLINE_IDS } from '../disciplines.ts'
import {
  EXERCISE_AGE_CATEGORY_MAX,
  EXERCISE_PLAYERS,
  EXERCISE_TAG_CATALOGUE,
  EXERCISE_TAG_PARTS,
  checkExerciseTags,
  exerciseTagCatalogue,
  templateAgeCategoryValues,
} from '../exercise-tags.ts'

const tags = (overrides = {}) => ({
  parts: ['main'],
  ageCategories: [],
  topics: [],
  equipment: [],
  playersMin: null,
  playersMax: null,
  ...overrides,
})

test('every discipline has its own topic and equipment lists, without duplicates', () => {
  for (const id of DISCIPLINE_IDS) {
    const { topics, equipment } = EXERCISE_TAG_CATALOGUE[id]
    assert.ok(topics.length > 0 && equipment.length > 0, id)
    assert.equal(new Set(topics).size, topics.length, id)
    assert.equal(new Set(equipment).size, equipment.length, id)
    for (const value of [...topics, ...equipment]) assert.match(value, /^[a-z][a-z0-9_]*$/)
  }
  assert.deepEqual([...EXERCISE_TAG_PARTS], ['warm_up', 'main', 'cool_down'])
  assert.deepEqual(EXERCISE_PLAYERS, { min: 1, max: 200 })
})

test('the lists of a discipline, football for an unknown one', () => {
  assert.equal(exerciseTagCatalogue('swimming'), EXERCISE_TAG_CATALOGUE.swimming)
  assert.equal(exerciseTagCatalogue('curling'), EXERCISE_TAG_CATALOGUE.football)
  assert.equal(exerciseTagCatalogue(null), EXERCISE_TAG_CATALOGUE.football)
  assert.ok(EXERCISE_TAG_CATALOGUE.football.topics.includes('passing_receiving'))
  assert.ok(!EXERCISE_TAG_CATALOGUE.swimming.topics.includes('passing_receiving'))
})

test('the template age category values of a discipline', () => {
  assert.ok(templateAgeCategoryValues('football').includes('orlik'))
  assert.ok(templateAgeCategoryValues('swimming').includes('dzieci_9_10'))
  assert.deepEqual(templateAgeCategoryValues('other'), [])
})

test('valid tags come back in catalogue order without duplicates', () => {
  const result = checkExerciseTags(
    'football',
    tags({
      parts: ['cool_down', 'warm_up', 'warm_up'],
      ageCategories: ['Club U9', 'orlik', 'skrzat', 'orlik'],
      topics: ['shooting', 'ball_mastery'],
      equipment: ['cones', 'balls'],
      playersMin: 4,
      playersMax: 4,
    }),
  )
  assert.deepEqual(result, {
    ok: true,
    tags: {
      parts: ['warm_up', 'cool_down'],
      ageCategories: ['skrzat', 'orlik', 'Club U9'],
      topics: ['ball_mastery', 'shooting'],
      equipment: ['balls', 'cones'],
      playersMin: 4,
      playersMax: 4,
    },
  })
})

test('a value outside the lists names its field and value', () => {
  assert.deepEqual(checkExerciseTags('football', tags({ parts: ['main', 'stretch'] })), {
    ok: false,
    field: 'parts',
    value: 'stretch',
  })
  assert.deepEqual(checkExerciseTags('football', tags({ topics: ['breathing'] })), {
    ok: false,
    field: 'topics',
    value: 'breathing',
  })
  assert.deepEqual(checkExerciseTags('swimming', tags({ topics: ['breathing'], equipment: ['cones'] })), {
    ok: false,
    field: 'equipment',
    value: 'cones',
  })
})

test('at least one part', () => {
  assert.deepEqual(checkExerciseTags('football', tags({ parts: [] })), { ok: false, field: 'parts', value: null })
})

test('an age category is 1–60 characters', () => {
  assert.deepEqual(checkExerciseTags('football', tags({ ageCategories: ['  '] })), {
    ok: false,
    field: 'ageCategories',
    value: '  ',
  })
  const long = 'x'.repeat(EXERCISE_AGE_CATEGORY_MAX + 1)
  assert.deepEqual(checkExerciseTags('football', tags({ ageCategories: [long] })), {
    ok: false,
    field: 'ageCategories',
    value: long,
  })
})

test('the number of players is both empty or both 1–200, from ≤ to', () => {
  const check = (playersMin, playersMax) => checkExerciseTags('other', tags({ playersMin, playersMax }))
  assert.equal(check(null, null).ok, true)
  assert.equal(check(1, 200).ok, true)
  assert.deepEqual(check(null, 5), { ok: false, field: 'playersMin', value: null })
  assert.deepEqual(check(5, null), { ok: false, field: 'playersMax', value: null })
  assert.deepEqual(check(0, 5), { ok: false, field: 'playersMin', value: null })
  assert.deepEqual(check(2.5, 5), { ok: false, field: 'playersMin', value: null })
  assert.deepEqual(check(5, 201), { ok: false, field: 'playersMax', value: null })
  assert.deepEqual(check(6, 5), { ok: false, field: 'playersMax', value: null })
})
