import { describe, expect, it } from '@jest/globals'
import { LIBRARY_LICENCE } from '../library'
import {
  STARTER_CLUB_NAME,
  STARTER_LICENCE,
  STARTER_VISIBILITY,
  checkStarterFile,
  parseStarterFileName,
  planStarterSync,
  starterCredit,
  starterHash,
  type StarterRow,
} from '../starter'

const exercise = (key: string, overrides: Record<string, unknown> = {}) => ({
  key,
  source: 'prog',
  name: 'Rondo 4×1',
  minutes: 10,
  organisation: 'Kwadrat 8×8 m',
  coachingPoints: 'Otwarta pozycja ciała',
  parts: ['main', 'warm_up'],
  ageCategories: ['orlik', 'zak'],
  topics: ['passing_receiving'],
  equipment: ['cones', 'balls'],
  playersMin: 5,
  playersMax: 10,
  ...overrides,
})

const file = (exercises: unknown[], overrides: Record<string, unknown> = {}) => ({
  discipline: 'football',
  language: 'pl',
  sources: { prog: { note: 'Na podstawie idei: programu X.' } },
  exercises,
  ...overrides,
})

const FOOTBALL_PL = { discipline: 'football' as const, language: 'pl' }

describe('starter vocabulary', () => {
  it('credits Vereino under the library licence, for clubs only until L-EX3 (Q-EX07)', () => {
    expect(STARTER_CLUB_NAME).toBe('Vereino')
    expect(STARTER_LICENCE).toBe(LIBRARY_LICENCE)
    expect(STARTER_VISIBILITY).toBe('clubs')
    expect(starterCredit({ sourceNote: 'n' })).toEqual({
      clubName: 'Vereino',
      authorName: null,
      adaptedFrom: null,
      sourceNote: 'n',
    })
  })
})

describe('parseStarterFileName', () => {
  it('reads a discipline and an outline language', () => {
    expect(parseStarterFileName('football.pl.json')).toEqual({ discipline: 'football', language: 'pl' })
    expect(parseStarterFileName('swimming.en.json')).toEqual({ discipline: 'swimming', language: 'en' })
  })

  it('refuses another name, an unknown discipline or language', () => {
    expect(parseStarterFileName('football.json')).toBeNull()
    expect(parseStarterFileName('chess.pl.json')).toBeNull()
    expect(parseStarterFileName('football.de.json')).toBeNull()
  })
})

describe('checkStarterFile', () => {
  it('returns the rows with tags in catalogue order and the source note', () => {
    const checked = checkStarterFile(file([exercise('fb-1')]), FOOTBALL_PL)
    expect(checked).toEqual({
      ok: true,
      set: {
        discipline: 'football',
        language: 'pl',
        rows: [
          {
            key: 'fb-1',
            name: 'Rondo 4×1',
            minutes: 10,
            organisation: 'Kwadrat 8×8 m',
            coachingPoints: 'Otwarta pozycja ciała',
            parts: ['warm_up', 'main'],
            ageCategories: ['zak', 'orlik'],
            topics: ['passing_receiving'],
            equipment: ['balls', 'cones'],
            playersMin: 5,
            playersMax: 10,
            sourceNote: 'Na podstawie idei: programu X.',
          },
        ],
      },
    })
  })

  it('lists schema problems with their path', () => {
    const checked = checkStarterFile(file([exercise('Bad Key')]), FOOTBALL_PL)
    expect(checked.ok).toBe(false)
    if (!checked.ok) expect(checked.problems[0]).toMatch(/^exercises\.0\.key: /)
  })

  it('lists every rule problem by key', () => {
    const checked = checkStarterFile(
      file(
        [
          exercise('a'),
          exercise('a'),
          exercise('b', { source: 'missing' }),
          exercise('c', { ageCategories: ['Grupa poranna'] }),
          exercise('d', { topics: ['juggling'] }),
          exercise('e', { parts: [] }),
          exercise('f', { ageCategories: [] }),
        ],
        { discipline: 'swimming', language: 'en' },
      ),
      FOOTBALL_PL,
    )
    expect(checked).toEqual({
      ok: false,
      problems: [
        'discipline: swimming is not football',
        'language: en is not pl',
        'a: duplicate key',
        'b: unknown source missing',
        'c: ageCategories Grupa poranna is no template value',
        'd: topics juggling',
        'e: parts',
        'f: ageCategories none',
      ],
    })
  })

  it('takes no age category for a discipline whose clubs add their own (other, #1738)', () => {
    const other = { discipline: 'other' as const, language: 'pl' }
    const otherFile = (exercises: unknown[]) => file(exercises, other)
    const checked = checkStarterFile(
      otherFile([exercise('ot-1', { ageCategories: [], topics: ['team_games'], equipment: ['balls'] })]),
      other,
    )
    expect(checked.ok && checked.set.rows[0].ageCategories).toEqual([])
    expect(checkStarterFile(otherFile([exercise('ot-2', { topics: ['team_games'], equipment: [] })]), other)).toEqual({
      ok: false,
      problems: ['ot-2: ageCategories orlik is no template value'],
    })
  })
})

const row = (key: string, overrides: Partial<StarterRow> = {}): StarterRow => ({
  key,
  name: 'n',
  minutes: 5,
  organisation: 'o',
  coachingPoints: 'c',
  parts: ['main'],
  ageCategories: ['orlik'],
  topics: ['shooting'],
  equipment: [],
  playersMin: 1,
  playersMax: 2,
  sourceNote: 's',
  ...overrides,
})

describe('starterHash', () => {
  it('changes with any field and stays the same otherwise', () => {
    expect(starterHash(row('a'))).toBe(starterHash(row('a')))
    expect(starterHash(row('a', { coachingPoints: 'd' }))).not.toBe(starterHash(row('a')))
    expect(starterHash(row('a', { sourceNote: 't' }))).not.toBe(starterHash(row('a')))
  })
})

describe('planStarterSync', () => {
  it('adds, changes, restores, removes and leaves alone (DD-EX13)', () => {
    const rows = [row('new'), row('same'), row('edited', { name: 'x' }), row('back'), row('back-edited', { name: 'y' })]
    const plan = planStarterSync(rows, [
      { key: 'same', status: 'listed', hash: starterHash(row('same')) },
      { key: 'edited', status: 'hidden_reported', hash: starterHash(row('edited')) },
      { key: 'back', status: 'removed', hash: starterHash(row('back')) },
      { key: 'back-edited', status: 'removed', hash: starterHash(row('back-edited')) },
      { key: 'gone', status: 'listed', hash: 'h' },
      { key: 'gone-before', status: 'removed', hash: 'h' },
    ])
    expect(plan).toEqual({
      add: ['new'],
      change: ['edited', 'back-edited'],
      restore: ['back', 'back-edited'],
      remove: ['gone'],
      unchanged: 1,
    })
  })

  it('is a no-op the second time', () => {
    const rows = [row('a')]
    expect(planStarterSync(rows, [{ key: 'a', status: 'listed', hash: starterHash(row('a')) }])).toEqual({
      add: [],
      change: [],
      restore: [],
      remove: [],
      unchanged: 1,
    })
  })
})
