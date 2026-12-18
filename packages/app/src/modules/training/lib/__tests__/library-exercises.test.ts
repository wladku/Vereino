import { describe, expect, it } from '@jest/globals'
import { loadExerciseSchema } from '../exercises'
import type { LibraryCredit, LibraryExercise } from '../library'
import {
  EXERCISE_HASH_LENGTH,
  ageCategoryLabels,
  exerciseContentHash,
  libraryExerciseSearchSchema,
  lookupOutlineExercise,
  outlineExerciseClub,
  outlineExerciseRef,
  outlineExerciseRefSchema,
  outlineOrigin,
  parseOutlineExerciseRef,
  searchesOutlineExercises,
} from '../library-exercises'

const ENTRY = '55555555-5555-4555-8555-555555555555'
const OUTLINE = '66666666-6666-4666-8666-666666666666'

const rondo: LibraryExercise = {
  name: 'Rondo 4v1',
  minutes: 10,
  organisation: 'A square of 10 m',
  coachingPoints: 'Open body',
  image: null,
}

const parts = (main: LibraryExercise[]) => ({ warm_up: [], main, cool_down: [] })

const credit = (overrides: Partial<LibraryCredit> = {}): LibraryCredit => ({
  clubName: 'Club A',
  authorName: 'Jan K.',
  adaptedFrom: null,
  ...overrides,
})

describe('exercise content hash', () => {
  it('is a fixed-length hex hash of the fields and the image position', () => {
    const hash = exerciseContentHash(rondo)
    expect(hash).toMatch(new RegExp(`^[0-9a-f]{${String(EXERCISE_HASH_LENGTH)}}$`))
    expect(exerciseContentHash({ ...rondo })).toBe(hash)
    expect(exerciseContentHash({ ...rondo, name: 'Rondo 5v2' })).not.toBe(hash)
    expect(exerciseContentHash({ ...rondo, minutes: 12 })).not.toBe(hash)
    expect(exerciseContentHash({ ...rondo, organisation: 'x' })).not.toBe(hash)
    expect(exerciseContentHash({ ...rondo, coachingPoints: 'x' })).not.toBe(hash)
    expect(exerciseContentHash({ ...rondo, image: 0 })).not.toBe(hash)
  })

  it('ignores the origin credit (a credit is no content)', () => {
    expect(exerciseContentHash({ ...rondo, origin: { kind: 'club', clubName: 'Club C' } })).toBe(
      exerciseContentHash(rondo),
    )
  })
})

describe('outline exercise refs', () => {
  const hash = exerciseContentHash(rondo)

  it('round-trips entry, part, index and hash', () => {
    const ref = outlineExerciseRef({ entryId: ENTRY, part: 'main', index: 3, hash })
    expect(ref).toBe(`${ENTRY}.main.3.${hash}`)
    expect(parseOutlineExerciseRef(ref)).toEqual({ entryId: ENTRY, part: 'main', index: 3, hash })
    expect(parseOutlineExerciseRef(`${ENTRY}.warm_up.0.${hash}`)?.part).toBe('warm_up')
    expect(parseOutlineExerciseRef(`${ENTRY}.cool_down.11.${hash}`)?.index).toBe(11)
  })

  it('refuses anything else', () => {
    expect(parseOutlineExerciseRef(ENTRY)).toBeNull()
    expect(parseOutlineExerciseRef(`${ENTRY}.middle.0.${hash}`)).toBeNull()
    expect(parseOutlineExerciseRef(`${ENTRY}.main.12.${hash}`)).toBeNull()
    expect(parseOutlineExerciseRef(`${ENTRY}.main.0.${hash.slice(1)}`)).toBeNull()
    expect(parseOutlineExerciseRef(`${ENTRY}.main.0.${hash.toUpperCase()}X`)).toBeNull()
    expect(outlineExerciseRefSchema.safeParse(`${ENTRY}.main.0.${hash}`).success).toBe(true)
    expect(outlineExerciseRefSchema.safeParse('x').success).toBe(false)
  })

  it('is a load source of kind outline', () => {
    const base = { id: OUTLINE, part: 'warm_up', outlineUpdatedAt: 'v1' }
    expect(
      loadExerciseSchema.safeParse({ ...base, source: { kind: 'outline', ref: `${ENTRY}.main.0.${hash}` } }).success,
    ).toBe(true)
    expect(loadExerciseSchema.safeParse({ ...base, source: { kind: 'outline', ref: ENTRY } }).success).toBe(false)
    expect(loadExerciseSchema.safeParse({ ...base, source: { kind: 'exercise', ref: ENTRY } }).success).toBe(true)
  })
})

describe('lookupOutlineExercise', () => {
  const ref = { entryId: ENTRY, part: 'main' as const, index: 0, hash: exerciseContentHash(rondo) }

  it('finds the exercise while its content is unchanged', () => {
    expect(lookupOutlineExercise(parts([rondo]), ref)).toEqual({ status: 'ok', exercise: rondo })
  })

  it('answers changed when the exercise was edited or moved away', () => {
    expect(lookupOutlineExercise(parts([{ ...rondo, minutes: 15 }]), ref)).toEqual({ status: 'changed' })
    expect(lookupOutlineExercise(parts([]), ref)).toEqual({ status: 'changed' })
  })
})

describe('credit and origin of a loaded outline exercise', () => {
  it('credits the exercise’s own origin, else the adapted-from club, else the publishing club', () => {
    expect(outlineExerciseClub({ ...rondo, origin: { kind: 'own', clubName: 'Club C' } }, credit())).toBe('Club C')
    expect(
      outlineExerciseClub(rondo, credit({ adaptedFrom: { entryId: null, clubName: 'Club B', authorName: null } })),
    ).toBe('Club B')
    expect(outlineExerciseClub(rondo, credit())).toBe('Club A')
  })

  it('keeps the ref and the club name only', () => {
    expect(outlineOrigin('ref', 'Club A')).toEqual({ kind: 'outline', ref: 'ref', clubName: 'Club A' })
  })
})

describe('library exercise search', () => {
  it('defaults to every source, ranking, page 1 of 20', () => {
    expect(libraryExerciseSearchSchema.parse({})).toEqual({ page: 1, pageSize: 20, source: 'all', sort: 'ranking' })
    expect(libraryExerciseSearchSchema.parse({ players: '8', discipline: 'swimming' })).toMatchObject({
      players: 8,
      discipline: 'swimming',
    })
    expect(libraryExerciseSearchSchema.safeParse({ source: 'mine' }).success).toBe(false)
  })

  it('leaves outline exercises out for other sources and tag filters (BR-EX2a)', () => {
    const base = libraryExerciseSearchSchema.parse({})
    expect(searchesOutlineExercises(base)).toBe(true)
    expect(searchesOutlineExercises({ ...base, source: 'outline' })).toBe(true)
    expect(searchesOutlineExercises({ ...base, source: 'shared' })).toBe(false)
    expect(searchesOutlineExercises({ ...base, source: 'starter' })).toBe(false)
    expect(searchesOutlineExercises({ ...base, topic: 'passing' })).toBe(false)
    expect(searchesOutlineExercises({ ...base, equipment: 'cones' })).toBe(false)
    expect(searchesOutlineExercises({ ...base, players: 8 })).toBe(false)
  })

  it('maps an age category value to the template labels (BR-EX2a)', () => {
    expect(ageCategoryLabels('orlik', 'football')).toEqual(['Orlik (U10–U11)'])
    expect(ageCategoryLabels('orlik', undefined)).toEqual(['Orlik (U10–U11)'])
    expect(ageCategoryLabels('orlik', 'swimming')).toEqual([])
    expect(ageCategoryLabels('nothing', undefined)).toEqual([])
  })
})
