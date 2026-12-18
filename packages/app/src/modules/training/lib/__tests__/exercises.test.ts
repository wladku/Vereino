import { describe, expect, it } from '@jest/globals'
import {
  EXERCISE_KINDS,
  appendExercise,
  canReadExercise,
  checkTags,
  exerciseCreateSchema,
  exerciseDiscipline,
  exerciseListQuerySchema,
  exerciseScopeTarget,
  exerciseUpdateSchema,
  exerciseVisibilityFilter,
  isLoadedCopy,
  loadExerciseSchema,
  loadOrigin,
  savedOrigin,
} from '../exercises'
import { emptyParts, type OutlineExercise, type OutlineParts } from '../outline'

const ME = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const SECTION = '33333333-3333-4333-8333-333333333333'
const ID = '44444444-4444-4444-8444-444444444444'

const exercise = (name: string): OutlineExercise => ({
  name,
  minutes: 10,
  organisation: '',
  coachingPoints: '',
  image: null,
})

describe('who reads and changes an exercise', () => {
  it('lets every coach read a club exercise and only the author (or the admin) an own one', () => {
    const own = { visibility: 'own', authorPersonId: ME }
    expect(canReadExercise(own, { personId: ME, clubAdmin: false })).toBe(true)
    expect(canReadExercise(own, { personId: OTHER, clubAdmin: false })).toBe(false)
    expect(canReadExercise(own, { personId: null, clubAdmin: false })).toBe(false)
    expect(canReadExercise(own, { personId: OTHER, clubAdmin: true })).toBe(true)
    expect(canReadExercise({ visibility: 'club', authorPersonId: ME }, { personId: OTHER, clubAdmin: false })).toBe(
      true,
    )
  })

  it('matches a coordinator only on a club exercise of their section', () => {
    const row = { id: ID, tenantId: 't', organizationId: 'o', authorPersonId: ME, sectionId: SECTION }
    expect(exerciseScopeTarget({ ...row, visibility: 'club' })).toEqual({
      id: ID,
      tenantId: 't',
      organizationId: 'o',
      personId: ME,
      sectionId: SECTION,
    })
    expect(exerciseScopeTarget({ ...row, visibility: 'own' }).sectionId).toBeNull()
    expect(exerciseScopeTarget({ ...row, sectionId: undefined, visibility: 'club' }).sectionId).toBeNull()
    expect(EXERCISE_KINDS).toEqual(['self', 'coordinator', 'club_admin'])
  })

  it('builds the list scope condition', () => {
    const coach = { personId: ME, clubAdmin: false }
    expect(exerciseVisibilityFilter('mine', coach)).toEqual({ authorPersonId: ME })
    expect(exerciseVisibilityFilter('mine', { personId: null, clubAdmin: true })).toBeNull()
    expect(exerciseVisibilityFilter('club', coach)).toEqual({ visibility: 'club' })
    expect(exerciseVisibilityFilter('all', coach)).toEqual({ $or: [{ visibility: 'club' }, { authorPersonId: ME }] })
    expect(exerciseVisibilityFilter('all', { personId: ME, clubAdmin: true })).toEqual({})
    expect(exerciseVisibilityFilter('all', { personId: null, clubAdmin: false })).toEqual({ visibility: 'club' })
  })
})

describe('input of a save, an edit, a load and the list', () => {
  it('parses a save with defaults and refuses an unknown key', () => {
    const parsed = exerciseCreateSchema.parse({ name: ' Rondo ', minutes: 10, parts: ['warm_up'] })
    expect(parsed).toMatchObject({
      name: 'Rondo',
      organisation: '',
      visibility: 'own',
      ageCategories: [],
      playersMin: null,
    })
    expect(exerciseCreateSchema.safeParse({ name: 'X', minutes: 10, parts: [], extra: 1 }).success).toBe(false)
    expect(
      exerciseCreateSchema.safeParse({
        name: 'X',
        minutes: 10,
        parts: ['main'],
        fromOutline: { outlineId: ID, part: 'main', index: 12 },
      }).success,
    ).toBe(false)
  })

  it('parses an edit, a load and a list query', () => {
    expect(exerciseUpdateSchema.parse({ id: ID, playersMin: null })).toEqual({ id: ID, playersMin: null })
    expect(
      loadExerciseSchema.safeParse({
        id: ID,
        part: 'main',
        source: { kind: 'library', ref: ID },
        outlineUpdatedAt: 'x',
      }).success,
    ).toBe(false)
    expect(exerciseListQuerySchema.parse({ players: '8' })).toEqual({
      page: 1,
      pageSize: 20,
      scope: 'all',
      sort: 'newest',
      players: 8,
    })
  })
})

describe('tags and discipline', () => {
  it('checks tags against the discipline and names the failing field', () => {
    expect(checkTags('football', { parts: ['main'], ageCategories: [], topics: ['shooting'], equipment: [] })).toEqual({
      ok: true,
      tags: {
        parts: ['main'],
        ageCategories: [],
        topics: ['shooting'],
        equipment: [],
        playersMin: null,
        playersMax: null,
      },
    })
    expect(
      checkTags('swimming', {
        parts: ['main'],
        ageCategories: [],
        topics: ['shooting'],
        equipment: [],
        playersMin: 2,
        playersMax: 4,
      }),
    ).toEqual({ ok: false, field: 'topics' })
  })

  it('takes the section discipline, else the chosen one, else football', () => {
    expect(exerciseDiscipline('swimming', 'other')).toBe('swimming')
    expect(exerciseDiscipline('curling', 'other')).toBe('other')
    expect(exerciseDiscipline(null, undefined)).toBe('football')
  })
})

describe('loading a copy into an outline (BR-EX1)', () => {
  it('credits the exercise’s own origin, else the club', () => {
    expect(loadOrigin({ id: ID, visibility: 'club', origin: null }, 'Klub A')).toEqual({
      kind: 'club',
      ref: ID,
      clubName: 'Klub A',
    })
    expect(loadOrigin({ id: ID, visibility: 'own', origin: { kind: 'shared', clubName: 'Klub B' } }, 'Klub A')).toEqual(
      { kind: 'own', ref: ID, clubName: 'Klub B' },
    )
    expect(savedOrigin(exercise('X'))).toBeNull()
    expect(savedOrigin({ ...exercise('X'), origin: { kind: 'own', clubName: 'Klub A' } })).toEqual({
      kind: 'own',
      clubName: 'Klub A',
    })
  })

  it('appends a copy with its origin, and refuses a full part', () => {
    const origin = { kind: 'own' as const, ref: ID, clubName: 'Klub A' }
    const content = { name: 'Rondo', minutes: 10, organisation: 'Pole', coachingPoints: 'Tempo' }
    const result = appendExercise({ ...emptyParts(), main: [exercise('A')] }, 'main', content, origin)
    if (!result.ok) throw new Error('expected a load')
    expect(result.index).toBe(1)
    expect(result.parts.main[1]).toEqual({ ...content, image: null, origin })
    expect(isLoadedCopy(result.parts, 'main', 1, ID)).toBe(true)
    expect(isLoadedCopy(result.parts, 'main', 0, ID)).toBe(false)
    expect(isLoadedCopy(result.parts, 'main', 5, ID)).toBe(false)
    const full: OutlineParts = {
      ...emptyParts(),
      main: Array.from({ length: 12 }, (_, i) => exercise(`E${String(i)}`)),
    }
    expect(appendExercise(full, 'main', content, origin)).toEqual({ ok: false, reason: 'part_full' })
  })
})
