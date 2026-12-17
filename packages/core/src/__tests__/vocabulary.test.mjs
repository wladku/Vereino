import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DISCIPLINE_IDS, DISCIPLINE_TEMPLATES, disciplineTemplate } from '../disciplines.ts'
import {
  DEFAULT_VOCABULARY,
  NEUTRAL_VOCABULARY,
  VARIANT_VOCABULARY_IDS,
  VOCABULARY_IDS,
  VOCABULARY_KEY_SEPARATOR,
  VOCABULARY_WORDS,
  clubVocabulary,
  isVocabularyId,
  parseVocabularyKey,
  personVocabulary,
  pickVocabularyKey,
  toVocabularyId,
  vocabularyKey,
} from '../vocabulary.ts'

test('the catalogue holds sport, instruction and classes; sport by default, classes neutral', () => {
  assert.deepEqual([...VOCABULARY_IDS], ['sport', 'instruction', 'classes'])
  assert.equal(DEFAULT_VOCABULARY, 'sport')
  assert.equal(NEUTRAL_VOCABULARY, 'classes')
  assert.deepEqual([...VARIANT_VOCABULARY_IDS], ['instruction', 'classes'])
  assert.equal(VOCABULARY_KEY_SEPARATOR, '__')
})

test('the words of each vocabulary are the Q-SV01 wordings', () => {
  assert.deepEqual(VOCABULARY_WORDS.sport.pl, { lead: ['trener', 'trenerka'], member: ['zawodnik', 'zawodniczka'] })
  assert.deepEqual(VOCABULARY_WORDS.sport.en, { lead: ['coach'], member: ['player'] })
  assert.deepEqual(VOCABULARY_WORDS.instruction.pl.lead, ['instruktor', 'instruktorka'])
  assert.deepEqual(VOCABULARY_WORDS.classes.pl.lead, ['prowadzący', 'prowadząca'])
  assert.deepEqual(VOCABULARY_WORDS.classes.pl.member, VOCABULARY_WORDS.instruction.pl.member)
  assert.deepEqual(VOCABULARY_WORDS.classes.en, VOCABULARY_WORDS.instruction.en)
})

test('every discipline template names its default vocabulary: football sport, swimming instruction, other classes', () => {
  assert.equal(DISCIPLINE_TEMPLATES.football.vocabulary, 'sport')
  assert.equal(DISCIPLINE_TEMPLATES.swimming.vocabulary, 'instruction')
  assert.equal(DISCIPLINE_TEMPLATES.other.vocabulary, 'classes')
  for (const id of DISCIPLINE_IDS) assert.ok(isVocabularyId(DISCIPLINE_TEMPLATES[id].vocabulary))
  assert.equal(disciplineTemplate('unknown').vocabulary, 'sport')
})

test('isVocabularyId and toVocabularyId accept only catalogue ids', () => {
  for (const id of VOCABULARY_IDS) {
    assert.equal(isVocabularyId(id), true)
    assert.equal(toVocabularyId(id), id)
  }
  for (const value of ['Sport', '', null, undefined, 3, {}]) {
    assert.equal(isVocabularyId(value), false)
    assert.equal(toVocabularyId(value), 'sport')
  }
})

test('vocabularyKey keeps the base key for sport and appends the suffix after the plural form', () => {
  assert.equal(vocabularyKey('activities.coach.title', 'sport'), 'activities.coach.title')
  assert.equal(vocabularyKey('activities.coach.title', 'instruction'), 'activities.coach.title__instruction')
  assert.equal(vocabularyKey('groups.members.count.few', 'classes'), 'groups.members.count.few__classes')
})

test('parseVocabularyKey splits a variant key and refuses anything else', () => {
  assert.deepEqual(parseVocabularyKey('a.b.few__classes'), { baseKey: 'a.b.few', vocabulary: 'classes' })
  assert.deepEqual(parseVocabularyKey('a__b__instruction'), { baseKey: 'a__b', vocabulary: 'instruction' })
  assert.equal(parseVocabularyKey('a.b'), null)
  assert.equal(parseVocabularyKey('__instruction'), null)
  assert.equal(parseVocabularyKey('a.b__sport'), null)
  assert.equal(parseVocabularyKey('a.b__other'), null)
})

test('clubVocabulary: the shared one, classes when sections differ, sport without a section', () => {
  assert.equal(clubVocabulary([]), 'sport')
  assert.equal(clubVocabulary(['instruction']), 'instruction')
  assert.equal(clubVocabulary(['instruction', 'instruction']), 'instruction')
  assert.equal(clubVocabulary(['sport', 'sport']), 'sport')
  assert.equal(clubVocabulary(['sport', 'instruction']), 'classes')
})

test("personVocabulary: the shared one of the person's sections, else the club's", () => {
  assert.equal(personVocabulary(['instruction'], 'classes'), 'instruction')
  assert.equal(personVocabulary(['sport', 'instruction'], 'classes'), 'classes')
  assert.equal(personVocabulary([], 'sport'), 'sport')
})

test('pickVocabularyKey returns the variant only when the dictionary knows it', () => {
  const dictionary = new Set(['k', 'k__instruction'])
  const has = (key) => dictionary.has(key)
  assert.equal(pickVocabularyKey(has, 'k', 'instruction'), 'k__instruction')
  assert.equal(pickVocabularyKey(has, 'k', 'classes'), 'k')
  assert.equal(pickVocabularyKey(has, 'k', 'sport'), 'k')
  assert.equal(
    pickVocabularyKey(() => true, 'k', 'sport'),
    'k',
  )
})
