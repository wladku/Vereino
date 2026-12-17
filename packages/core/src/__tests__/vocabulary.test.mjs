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
  vocabularyT,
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

// vocabularyT (moved from @vereino/ui in #1683): the variant, else the base text, never the call site's fallback.
// The platform translator's rule: dict[key] ?? fallback ?? key, with {param} replaced.
function translator(dict) {
  return (key, fallbackOrParams, params) => {
    const fallback = typeof fallbackOrParams === 'string' ? fallbackOrParams : undefined
    const values = typeof fallbackOrParams === 'string' ? params : fallbackOrParams
    const template = dict[key] ?? fallback ?? key
    return values
      ? template.replace(/\{(\w+)\}/g, (match, name) => (name in values ? String(values[name]) : match))
      : template
  }
}

const dict = {
  'm.coach': 'Trener',
  'm.coach__instruction': 'Instruktor',
  'm.cancelled': 'Odwołany przez: {name} (trener)',
  'm.cancelled__classes': 'Odwołany przez: {name} (prowadzący)',
  'm.count.few': '{count} zawodników',
  'm.count.few__instruction': '{count} uczestników',
}
const t = translator(dict)

test('sport and a missing vocabulary are the base translator itself', () => {
  assert.equal(vocabularyT(t, 'sport'), t)
  assert.equal(vocabularyT(t, null), t)
  assert.equal(vocabularyT(t, undefined), t)
})

test('a vocabulary reads its variant, with or without params and fallback', () => {
  const instruction = vocabularyT(t, 'instruction')
  assert.equal(instruction('m.coach'), 'Instruktor')
  assert.equal(instruction('m.coach', 'Coach'), 'Instruktor')
  assert.equal(instruction('m.count.few', { count: 3 }), '3 uczestników')
  const classes = vocabularyT(t, 'classes')
  assert.equal(classes('m.cancelled', 'Cancelled by {name}', { name: 'Anna' }), 'Odwołany przez: Anna (prowadzący)')
})

test('a missing variant falls back to the base text, not to the call site fallback, and keeps the params', () => {
  const classes = vocabularyT(t, 'classes')
  assert.equal(classes('m.coach', 'Coach (fallback)'), 'Trener')
  assert.equal(classes('m.count.few', { count: 5 }), '5 zawodników')
  assert.equal(vocabularyT(t, 'instruction')('m.cancelled', 'x', { name: 'Ola' }), 'Odwołany przez: Ola (trener)')
})

test('a key missing everywhere answers the call site fallback, else the key, as the platform does', () => {
  const instruction = vocabularyT(t, 'instruction')
  assert.equal(instruction('m.unknown', 'Fallback'), 'Fallback')
  assert.equal(instruction('m.unknown'), 'm.unknown')
})

// vocabularyFallbackT (#1683): the server's (key, fallback, params) translator, as `createFallbackTranslator` builds it.
import { vocabularyFallbackT } from '../vocabulary.ts'

function fallbackTranslator(dict) {
  const base = translator(dict)
  return (key, fallback, params) => {
    const value = params ? base(key, params) : base(key)
    if (value !== key) return value
    if (fallback === undefined) return key
    return params
      ? fallback.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
      : fallback
  }
}
const ft = fallbackTranslator(dict)

test('the fallback translator: sport and no vocabulary are the translator itself', () => {
  assert.equal(vocabularyFallbackT(ft, 'sport'), ft)
  assert.equal(vocabularyFallbackT(ft, null), ft)
})

test('the fallback translator reads the variant, else the base text, else the call site fallback', () => {
  const classes = vocabularyFallbackT(ft, 'classes')
  assert.equal(classes('m.cancelled', 'Cancelled by {name}', { name: 'Anna' }), 'Odwołany przez: Anna (prowadzący)')
  assert.equal(classes('m.coach', 'Coach'), 'Trener')
  assert.equal(vocabularyFallbackT(ft, 'instruction')('m.coach'), 'Instruktor')
  assert.equal(classes('m.unknown', 'Fallback {x}', { x: 1 }), 'Fallback 1')
  assert.equal(classes('m.unknown'), 'm.unknown')
})
