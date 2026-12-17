import { describe, expect, it } from '@jest/globals'
import {
  DISPATCH_VOCABULARY_KEY,
  notificationVocabulary,
  paramsWithVocabulary,
  splitDispatchVocabulary,
  withVocabularyKeys,
  withoutVocabulary,
} from '../notification-vocabulary'

const KNOWN = new Set([
  'a.title__instruction',
  'a.titleWithClub__instruction',
  'a.body__instruction',
  'a.body__classes',
])
const has = (key: string) => KNOWN.has(key)

describe('withVocabularyKeys', () => {
  it('returns the batch itself without a vocabulary, for sport and when no variant exists', () => {
    const batch = { titleKey: 'a.title', title: 'a.title', bodyKey: 'a.body', body: 'a.body' }
    expect(withVocabularyKeys(batch, null, has)).toBe(batch)
    expect(withVocabularyKeys(batch, undefined, has)).toBe(batch)
    expect(withVocabularyKeys(batch, 'sport', has)).toBe(batch)
    const plain = { titleKey: 'b.title', bodyKey: 'b.body' }
    expect(withVocabularyKeys(plain, 'instruction', has)).toBe(plain)
  })

  it('stores the variant keys and moves a text equal to its key along', () => {
    const batch = { recipientUserIds: ['u'], titleKey: 'a.title', title: 'a.title', bodyKey: 'a.body', body: 'Body' }
    expect(withVocabularyKeys(batch, 'instruction', has)).toEqual({
      recipientUserIds: ['u'],
      titleKey: 'a.title__instruction',
      title: 'a.title__instruction',
      bodyKey: 'a.body__instruction',
      body: 'Body',
    })
  })

  it('changes only the keys with a variant and leaves absent fields absent', () => {
    expect(withVocabularyKeys({ titleKey: 'a.title', bodyKey: 'a.body' }, 'classes', has)).toEqual({
      titleKey: 'a.title',
      bodyKey: 'a.body__classes',
    })
    expect(withVocabularyKeys({ bodyKey: 'a.body', body: 'a.body' }, 'classes', has)).toEqual({
      bodyKey: 'a.body__classes',
      body: 'a.body__classes',
    })
    expect(withVocabularyKeys({ titleKey: 'a.titleWithClub' }, 'instruction', has)).toEqual({
      titleKey: 'a.titleWithClub__instruction',
    })
  })
})

describe('withoutVocabulary and notificationVocabulary', () => {
  it('strips a known words suffix only', () => {
    expect(withoutVocabulary('a.body__instruction')).toBe('a.body')
    expect(withoutVocabulary('a.body__other')).toBe('a.body__other')
    expect(withoutVocabulary('a.body')).toBe('a.body')
    expect(withoutVocabulary(null)).toBeNull()
    expect(withoutVocabulary(undefined)).toBeUndefined()
    expect(withoutVocabulary('')).toBe('')
  })

  it('reads the vocabulary from the title key, else the body key', () => {
    expect(notificationVocabulary({ titleKey: 'a.title__classes', bodyKey: 'a.body__instruction' })).toBe('classes')
    expect(notificationVocabulary({ titleKey: 'a.title', bodyKey: 'a.body__instruction' })).toBe('instruction')
    expect(notificationVocabulary({ titleKey: null, bodyKey: null })).toBeNull()
    expect(notificationVocabulary({})).toBeNull()
    expect(notificationVocabulary({ titleKey: 'a.title', bodyKey: 'a.body' })).toBeNull()
  })
})

describe('paramsWithVocabulary and splitDispatchVocabulary', () => {
  it("stores the vocabulary next to object params only, and never for today's words", () => {
    expect(paramsWithVocabulary({ a: 1 }, 'instruction')).toEqual({ a: 1, [DISPATCH_VOCABULARY_KEY]: 'instruction' })
    const params = { a: 1 }
    expect(paramsWithVocabulary(params, 'sport')).toBe(params)
    expect(paramsWithVocabulary(params, null)).toBe(params)
    expect(paramsWithVocabulary(params, undefined)).toBe(params)
    expect(paramsWithVocabulary([1], 'classes')).toEqual([1])
    expect(paramsWithVocabulary(null, 'classes')).toBeNull()
  })

  it('splits the stored params back into the template params and the vocabulary', () => {
    expect(splitDispatchVocabulary({ a: 1, [DISPATCH_VOCABULARY_KEY]: 'classes' })).toEqual({
      params: { a: 1 },
      vocabulary: 'classes',
    })
    expect(splitDispatchVocabulary({ a: 1, [DISPATCH_VOCABULARY_KEY]: 'nonsense' })).toEqual({
      params: { a: 1 },
      vocabulary: null,
    })
    const plain = { a: 1 }
    expect(splitDispatchVocabulary(plain)).toEqual({ params: plain, vocabulary: null })
    expect(splitDispatchVocabulary('x')).toEqual({ params: 'x', vocabulary: null })
  })
})
