import { describe, expect, it } from '@jest/globals'
import {
  SQUAD_MAX_MEMBERS,
  calledUpAmong,
  calledUpStatus,
  isSquadActivityType,
  sameMembers,
  squadClosed,
  squadDiff,
  squadProblem,
  squadVersionMatches,
  uniqueIds,
} from '../squads'

// Match call-up spec phase 1 (#1927): the squad's pure rules.
const NOW = new Date('2026-12-23T10:00:00Z')
const LATER = { status: 'planned', startAt: new Date('2026-12-26T10:00:00Z') }

describe('isSquadActivityType', () => {
  it('takes a match, a sparring and a tournament only', () => {
    expect(['match', 'sparring', 'tournament'].every(isSquadActivityType)).toBe(true)
    expect(isSquadActivityType('training')).toBe(false)
    expect(isSquadActivityType('competition')).toBe(false)
    expect(isSquadActivityType(null)).toBe(false)
    expect(isSquadActivityType(undefined)).toBe(false)
  })
})

describe('squadClosed', () => {
  it('is open for a planned session before its start', () => {
    expect(squadClosed(LATER, NOW)).toBe(false)
  })
  it('closes at the start and for any other status', () => {
    expect(squadClosed({ status: 'planned', startAt: NOW }, NOW)).toBe(true)
    expect(squadClosed({ ...LATER, status: 'cancelled' }, NOW)).toBe(true)
    expect(squadClosed({ ...LATER, status: 'done' }, NOW)).toBe(true)
  })
})

describe('squadProblem', () => {
  const candidates = new Set(['a', 'b', 'c'])
  const base = { activityType: 'match', session: LATER, candidateIds: candidates, now: NOW }

  it('accepts candidates, duplicates counted once', () => {
    expect(squadProblem({ ...base, personIds: ['a', 'b', 'a'] })).toBeNull()
  })
  it('refuses a session that takes no squad first', () => {
    expect(squadProblem({ ...base, activityType: 'training', personIds: [] })).toEqual({ code: 'squad_not_allowed' })
  })
  it('refuses a closed session', () => {
    expect(squadProblem({ ...base, session: { ...LATER, status: 'done' }, personIds: ['a'] })).toEqual({
      code: 'squad_closed',
    })
  })
  it('refuses an empty and an oversized squad', () => {
    expect(squadProblem({ ...base, personIds: [] })).toEqual({ code: 'squad_empty' })
    const many = Array.from({ length: SQUAD_MAX_MEMBERS + 1 }, (_, index) => `p${String(index)}`)
    expect(squadProblem({ ...base, personIds: many })).toEqual({ code: 'squad_too_large' })
  })
  it('names every person outside the candidates', () => {
    expect(squadProblem({ ...base, personIds: ['a', 'x', 'y', 'x'] })).toEqual({
      code: 'squad_person_not_candidate',
      personIds: ['x', 'y'],
    })
  })
})

describe('uniqueIds and squadDiff', () => {
  it('keeps the first order', () => {
    expect(uniqueIds(['b', 'a', 'b'])).toEqual(['b', 'a'])
  })
  it('adds everyone on a first send', () => {
    expect(squadDiff([], ['a', 'b'])).toEqual({ added: ['a', 'b'], removed: [] })
  })
  it('lists the added and the removed of an update', () => {
    expect(squadDiff(['a', 'b'], ['b', 'c'])).toEqual({ added: ['c'], removed: ['a'] })
  })
  it('sameMembers ignores order', () => {
    expect(sameMembers(['a', 'b'], ['b', 'a'])).toBe(true)
    expect(sameMembers(['a'], ['a', 'b'])).toBe(false)
  })
})

describe('calledUpStatus', () => {
  const members = new Set(['a'])
  it('is null without a squad or for a session that takes none', () => {
    expect(calledUpStatus({ activityType: 'match', members: null, personId: 'a', onRoster: true })).toBeNull()
    expect(calledUpStatus({ activityType: 'training', members, personId: 'a', onRoster: true })).toBeNull()
  })
  it('is true for a member on the roster and false otherwise', () => {
    expect(calledUpStatus({ activityType: 'match', members, personId: 'a', onRoster: true })).toBe(true)
    expect(calledUpStatus({ activityType: 'match', members, personId: 'a', onRoster: false })).toBe(false)
    expect(calledUpStatus({ activityType: 'match', members, personId: 'b', onRoster: true })).toBe(false)
  })
})

describe('calledUpAmong', () => {
  it('is the roster without a squad and the members on it with one', () => {
    expect(calledUpAmong(['a', 'b'], null)).toEqual(['a', 'b'])
    expect(calledUpAmong(['a', 'b'], new Set(['b', 'z']))).toEqual(['b'])
  })
})

describe('squadVersionMatches', () => {
  const version = new Date('2026-12-23T09:00:00.123Z')
  it('wants no version for a first send', () => {
    expect(squadVersionMatches(null, null)).toBe(true)
    expect(squadVersionMatches(null, undefined)).toBe(true)
    expect(squadVersionMatches(null, version.toISOString())).toBe(false)
  })
  it('compares the instant of an update', () => {
    expect(squadVersionMatches(version, version.toISOString())).toBe(true)
    expect(squadVersionMatches(version, '2026-12-23T09:00:00.000Z')).toBe(false)
    expect(squadVersionMatches(version, null)).toBe(false)
    expect(squadVersionMatches(version, 'not a date')).toBe(false)
  })
})
