import { describe, expect, it } from '@jest/globals'
import { loadExerciseSchema } from '../exercises'
import { LIBRARY_TERMS_VERSION } from '../library'
import {
  LIBRARY_SUBJECTS,
  SHARED_EXERCISE_KINDS,
  isSharedExerciseRef,
  libraryExerciseRefSchema,
  rateExerciseSchema,
  reportExerciseSchema,
  shareExerciseSchema,
  shareHash,
  sharedExerciseClub,
  sharedExerciseCredit,
  sharedKindsFor,
  sharedOrigin,
  sharedRefsOf,
  sharedTags,
  withdrawExerciseSchema,
} from '../library-shared-exercises'
import type { OutlineExercise, OutlineParts } from '../outline'

const SHARED = '77777777-7777-4777-8777-777777777777'
const OTHER = '88888888-8888-4888-8888-888888888888'
const OUTLINE_REF = `55555555-5555-4555-8555-555555555555.main.0.${'a'.repeat(16)}`

const tags = {
  parts: ['main', 'warm_up'],
  ageCategories: ['orlik', 'club-own'],
  topics: ['passing'],
  equipment: ['cones'],
  playersMin: 6,
  playersMax: 12,
}
const content = { name: 'Rondo 4v1', minutes: 10, organisation: 'A square', coachingPoints: 'Open body' }

const exercise = (origin?: OutlineExercise['origin']): OutlineExercise => ({
  name: 'x',
  minutes: 5,
  organisation: '',
  coachingPoints: '',
  image: null,
  ...(origin ? { origin } : {}),
})

describe('shared exercise vocabulary', () => {
  it('names the row kinds and the subjects of the rating, use and report rows (DD-EX06)', () => {
    expect(SHARED_EXERCISE_KINDS).toEqual(['shared', 'starter'])
    expect(LIBRARY_SUBJECTS).toEqual(['outline', 'exercise'])
  })

  it('asks every author to accept the terms again for the exercise library (Q-EX08)', () => {
    expect(LIBRARY_TERMS_VERSION).toBe('2026-12-18')
  })
})

describe('refs', () => {
  it('tells a shared row id from an outline exercise ref', () => {
    expect(isSharedExerciseRef(SHARED)).toBe(true)
    expect(isSharedExerciseRef(OUTLINE_REF)).toBe(false)
    expect(isSharedExerciseRef('abcdef12-7777-4777-8777-777777777777')).toBe(true)
    expect(isSharedExerciseRef('ABCDEF12-7777-4777-8777-777777777777')).toBe(false)
  })

  it('accepts either in a request and refuses anything else', () => {
    expect(libraryExerciseRefSchema.safeParse(SHARED).success).toBe(true)
    expect(libraryExerciseRefSchema.safeParse(OUTLINE_REF).success).toBe(true)
    expect(libraryExerciseRefSchema.safeParse('nope').success).toBe(false)
  })

  it('reads the kinds a search source covers', () => {
    expect(sharedKindsFor('all')).toEqual(['shared', 'starter'])
    expect(sharedKindsFor('shared')).toEqual(['shared'])
    expect(sharedKindsFor('starter')).toEqual(['starter'])
    expect(sharedKindsFor('outline')).toEqual([])
  })
})

describe('sharedTags (DD-EX08)', () => {
  it('drops the age categories the club added itself and names them', () => {
    const result = sharedTags('football', tags)
    expect(result.tags.ageCategories).toEqual(['orlik'])
    expect(result.dropped).toEqual(['club-own'])
    expect(result.tags.parts).toEqual(['main', 'warm_up'])
    expect(result.tags.topics).toEqual(['passing'])
    expect(result.tags.equipment).toEqual(['cones'])
    expect(result.tags.playersMin).toBe(6)
    expect(result.tags.playersMax).toBe(12)
  })

  it('keeps nothing of a discipline without categories', () => {
    expect(sharedTags('other', tags).dropped).toEqual(['orlik', 'club-own'])
  })
})

describe('shareHash', () => {
  it('ignores the order of tags and the club-only categories', () => {
    const a = shareHash('football', content, tags)
    const b = shareHash('football', content, {
      ...tags,
      parts: ['warm_up', 'main'],
      ageCategories: ['orlik'],
    })
    expect(a).toBe(b)
  })

  it('changes with any field, tag or the discipline', () => {
    const base = shareHash('football', content, tags)
    expect(shareHash('football', { ...content, minutes: 12 }, tags)).not.toBe(base)
    expect(shareHash('football', content, { ...tags, topics: ['shooting'] })).not.toBe(base)
    expect(shareHash('swimming', content, tags)).not.toBe(base)
  })
})

describe('credit and origin (DD-EX03)', () => {
  it('names the club, the author with consent, and a first club the exercise came from', () => {
    expect(sharedExerciseCredit({ clubName: 'A', authorName: 'J. K.', origin: null })).toEqual({
      clubName: 'A',
      authorName: 'J. K.',
      adaptedFrom: null,
    })
    expect(sharedExerciseCredit({ clubName: 'A', authorName: null, origin: { kind: 'own', clubName: 'A' } })).toEqual({
      clubName: 'A',
      authorName: null,
      adaptedFrom: null,
    })
    expect(
      sharedExerciseCredit({ clubName: 'A', authorName: null, origin: { kind: 'shared', clubName: 'B', ref: SHARED } }),
    ).toEqual({ clubName: 'A', authorName: null, adaptedFrom: { entryId: null, clubName: 'B', authorName: null } })
  })

  it('credits the first club on a loaded copy', () => {
    expect(sharedExerciseClub({ clubName: 'A', authorName: null, adaptedFrom: null })).toBe('A')
    expect(
      sharedExerciseClub({
        clubName: 'A',
        authorName: null,
        adaptedFrom: { entryId: null, clubName: 'B', authorName: null },
      }),
    ).toBe('B')
  })

  it('gives a loaded copy its kind, id, version and club', () => {
    expect(sharedOrigin({ id: SHARED, kind: 'shared', version: 3 }, 'A')).toEqual({
      kind: 'shared',
      ref: SHARED,
      version: 3,
      clubName: 'A',
    })
    expect(sharedOrigin({ id: SHARED, kind: 'starter', version: 1 }, 'Vereino').kind).toBe('starter')
  })
})

describe('sharedRefsOf (uses, BR-EX4)', () => {
  it('lists each shared or starter exercise an outline holds once', () => {
    const parts: OutlineParts = {
      warm_up: [exercise({ kind: 'shared', ref: SHARED, clubName: 'A' }), exercise()],
      main: [
        exercise({ kind: 'starter', ref: OTHER, clubName: 'Vereino' }),
        exercise({ kind: 'shared', ref: SHARED, clubName: 'A' }),
        exercise({ kind: 'outline', ref: OUTLINE_REF, clubName: 'B' }),
        exercise({ kind: 'own', ref: SHARED, clubName: 'A' }),
      ],
      cool_down: [exercise({ kind: 'shared', clubName: 'A' }), exercise({ kind: 'shared', ref: 'x', clubName: 'A' })],
    }
    expect(sharedRefsOf(parts)).toEqual([SHARED, OTHER])
  })
})

describe('command inputs', () => {
  it('shares at a publication level with optional terms and image rights', () => {
    expect(shareExerciseSchema.parse({ id: SHARED, visibility: 'clubs' })).toEqual({ id: SHARED, visibility: 'clubs' })
    expect(
      shareExerciseSchema.safeParse({ id: SHARED, visibility: 'public', acceptTerms: true, confirmImageRights: true })
        .success,
    ).toBe(true)
    expect(shareExerciseSchema.safeParse({ id: SHARED, visibility: 'club' }).success).toBe(false)
    expect(withdrawExerciseSchema.safeParse({ id: SHARED, extra: 1 }).success).toBe(false)
  })

  it('rates 1–5 and reports with a reason and an optional note', () => {
    expect(rateExerciseSchema.safeParse({ exerciseId: SHARED, stars: 5 }).success).toBe(true)
    expect(rateExerciseSchema.safeParse({ exerciseId: SHARED, stars: 6 }).success).toBe(false)
    expect(reportExerciseSchema.parse({ exerciseId: SHARED, reason: 'copyright' }).note).toBeNull()
    expect(reportExerciseSchema.safeParse({ exerciseId: SHARED, reason: 'spam' }).success).toBe(false)
  })

  it('loads a shared or starter exercise by its id', () => {
    const base = { id: OTHER, part: 'main', outlineUpdatedAt: '2026-12-18T10:00:00.000Z' }
    expect(loadExerciseSchema.safeParse({ ...base, source: { kind: 'shared', ref: SHARED } }).success).toBe(true)
    expect(loadExerciseSchema.safeParse({ ...base, source: { kind: 'starter', ref: SHARED } }).success).toBe(true)
    expect(loadExerciseSchema.safeParse({ ...base, source: { kind: 'shared', ref: OUTLINE_REF } }).success).toBe(false)
  })
})
