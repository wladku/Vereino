import { describe, expect, it } from '@jest/globals'
import { confirmerRole, confirmersOf, confirmsForSelf } from '../confirmers'
import { askingFloor, currentConfirmation, isAsking, scopeCovers, stateCounts, subjectState } from '../status'

const TODAY = '2026-12-17'

describe('confirmsForSelf', () => {
  it('is true from the 18th birthday on', () => {
    expect(confirmsForSelf('2008-12-17', TODAY)).toBe(true)
    expect(confirmsForSelf('2008-12-18T00:00:00.000Z', TODAY)).toBe(false)
  })

  it('is false without a birth date or with a malformed one', () => {
    expect(confirmsForSelf(null, TODAY)).toBe(false)
    expect(confirmsForSelf(undefined, TODAY)).toBe(false)
    expect(confirmsForSelf('not-a-date', TODAY)).toBe(false)
  })
})

describe('confirmersOf', () => {
  it('names the adult themself', () => {
    expect(confirmersOf({ personId: 'a', birthDate: '1990-01-01' }, ['g'], TODAY)).toEqual(['a'])
  })

  it('names the active guardians of a minor or a person without a birth date', () => {
    expect(confirmersOf({ personId: 'k', birthDate: '2015-05-05' }, ['m', 'd', 'm'], TODAY)).toEqual(['m', 'd'])
    expect(confirmersOf({ personId: 'k', birthDate: null }, ['k', 'm'], TODAY)).toEqual(['m'])
    expect(confirmersOf({ personId: 'k', birthDate: null }, [], TODAY)).toEqual([])
  })
})

describe('confirmerRole', () => {
  const kid = { personId: 'k', birthDate: '2009-06-01' }
  const adult = { personId: 'a', birthDate: '1990-01-01' }

  it('lets an adult confirm for themself only', () => {
    expect(confirmerRole('a', adult, [], TODAY)).toBe('self')
    expect(confirmerRole('g', adult, ['g'], TODAY)).toBeNull()
  })

  it('lets an active guardian confirm for a minor, never the minor', () => {
    expect(confirmerRole('m', kid, ['m'], TODAY)).toBe('guardian')
    expect(confirmerRole('k', kid, ['k'], TODAY)).toBeNull()
    expect(confirmerRole('x', kid, ['m'], TODAY)).toBeNull()
  })
})

describe('askingFloor', () => {
  it('is the highest version that asks again, at least 1', () => {
    expect(askingFloor([])).toBe(1)
    expect(askingFloor([{ number: 1, asksAgain: true }])).toBe(1)
    expect(
      askingFloor([
        { number: 1, asksAgain: true },
        { number: 2, asksAgain: true },
        { number: 3, asksAgain: false },
      ]),
    ).toBe(2)
  })
})

describe('isAsking', () => {
  it('asks while published and not past valid_until', () => {
    expect(isAsking({ status: 'published', validUntil: null }, TODAY)).toBe(true)
    expect(isAsking({ status: 'published', validUntil: TODAY }, TODAY)).toBe(true)
    expect(isAsking({ status: 'published', validUntil: '2026-12-16' }, TODAY)).toBe(false)
    expect(isAsking({ status: 'draft', validUntil: null }, TODAY)).toBe(false)
    expect(isAsking({ status: 'archived', validUntil: null }, TODAY)).toBe(false)
  })
})

describe('currentConfirmation and subjectState', () => {
  const rows = [
    { id: 'v1', versionNumber: 1, confirmedAt: new Date('2026-12-01T10:00:00Z') },
    { id: 'v2a', versionNumber: 2, confirmedAt: new Date('2026-12-10T10:00:00Z') },
    { id: 'v2b', versionNumber: 2, confirmedAt: new Date('2026-12-09T10:00:00Z') },
  ]

  it('picks the newest confirmation at or above the floor', () => {
    expect(currentConfirmation(rows, 1)?.id).toBe('v2a')
    expect(currentConfirmation(rows, 2)?.id).toBe('v2a')
    expect(currentConfirmation([rows[2], rows[1]], 2)?.id).toBe('v2a')
    expect(currentConfirmation(rows, 3)).toBeNull()
  })

  it('reads confirmed, missing or no confirmer', () => {
    expect(subjectState(true, 0)).toBe('confirmed')
    expect(subjectState(false, 2)).toBe('missing')
    expect(subjectState(false, 0)).toBe('no_confirmer')
  })

  it('counts states', () => {
    expect(stateCounts(['confirmed', 'missing', 'missing', 'no_confirmer'])).toEqual({
      confirmed: 1,
      missing: 2,
      no_confirmer: 1,
    })
  })
})

describe('scopeCovers', () => {
  const memberships = [{ groupId: 'g1', sectionId: 's1' }]

  it('covers any participant for a club document', () => {
    expect(scopeCovers({ scopeKind: 'club', sectionId: null, groupId: null }, memberships)).toBe(true)
    expect(scopeCovers({ scopeKind: 'club', sectionId: null, groupId: null }, [])).toBe(false)
  })

  it('covers the participants of the section or the group', () => {
    expect(scopeCovers({ scopeKind: 'section', sectionId: 's1', groupId: null }, memberships)).toBe(true)
    expect(scopeCovers({ scopeKind: 'section', sectionId: 's2', groupId: null }, memberships)).toBe(false)
    expect(scopeCovers({ scopeKind: 'group', sectionId: null, groupId: 'g1' }, memberships)).toBe(true)
    expect(scopeCovers({ scopeKind: 'group', sectionId: null, groupId: 'g2' }, memberships)).toBe(false)
  })
})
