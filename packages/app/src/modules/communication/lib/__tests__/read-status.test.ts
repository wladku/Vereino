import { describe, expect, it } from '@jest/globals'
import {
  addressedPersonIds,
  byName,
  hasOpened,
  newestAddressedMessageAt,
  readStatusSummary,
  wardsByGuardian,
} from '../read-status'

const at = (iso: string) => new Date(iso)

describe('the newest message the count is measured against (#2188)', () => {
  it('takes the newest message for everyone that is not deleted', () => {
    expect(
      newestAddressedMessageAt([
        { audience: 'all', deleted: false, createdAt: at('2027-01-01T10:00:00Z') },
        { audience: 'all', deleted: false, createdAt: at('2027-01-01T12:00:00Z') },
        { audience: 'all', deleted: false, createdAt: at('2027-01-01T11:00:00Z') },
      ]),
    ).toEqual(at('2027-01-01T12:00:00Z'))
  })

  it("skips a member's reply to the staff and a deleted message", () => {
    expect(
      newestAddressedMessageAt([
        { audience: 'all', deleted: false, createdAt: at('2027-01-01T10:00:00Z') },
        { audience: 'staff', deleted: false, createdAt: at('2027-01-01T12:00:00Z') },
        { audience: 'all', deleted: true, createdAt: at('2027-01-01T13:00:00Z') },
      ]),
    ).toEqual(at('2027-01-01T10:00:00Z'))
  })

  it('is null without any such message', () => {
    expect(newestAddressedMessageAt([])).toBeNull()
    expect(
      newestAddressedMessageAt([{ audience: 'staff', deleted: false, createdAt: at('2027-01-01T10:00:00Z') }]),
    ).toBeNull()
  })
})

describe('the addressed people', () => {
  it('keeps the participants who are not the thread staff, each once', () => {
    expect(
      addressedPersonIds([
        { personId: 'author', reasons: ['author'] },
        { personId: 'coach', reasons: ['coach', 'guardian'] },
        { personId: 'admin', reasons: ['staff'] },
        { personId: 'parent', reasons: ['guardian'] },
        { personId: 'adult', reasons: ['participant'] },
        { personId: 'parent', reasons: ['guardian'] },
        { personId: 'direct', reasons: ['direct'] },
      ]),
    ).toEqual(['parent', 'adult', 'direct'])
  })
})

describe('whether a person opened the thread', () => {
  const since = at('2027-01-01T12:00:00Z')

  it('counts a read marker at or after the newest message', () => {
    expect(hasOpened(at('2027-01-01T12:00:00Z'), since)).toBe(true)
    expect(hasOpened(at('2027-01-01T13:00:00Z'), since)).toBe(true)
  })

  it('does not count an older marker or none (an e-mail read moves no marker)', () => {
    expect(hasOpened(at('2027-01-01T11:59:59Z'), since)).toBe(false)
    expect(hasOpened(null, since)).toBe(false)
    expect(hasOpened(null, null)).toBe(false)
  })

  it('counts any marker when there is no message to measure against', () => {
    expect(hasOpened(at('2020-01-01T00:00:00Z'), null)).toBe(true)
  })
})

describe('opened by n of m', () => {
  it('counts the opened and lists who has not, in the addressed order', () => {
    const since = at('2027-01-01T12:00:00Z')
    const markers = new Map([
      ['a', at('2027-01-01T12:30:00Z')],
      ['b', at('2027-01-01T11:00:00Z')],
    ])
    expect(readStatusSummary(['a', 'b', 'c'], markers, since)).toEqual({
      addressedCount: 3,
      openedCount: 1,
      notOpenedIds: ['b', 'c'],
    })
  })

  it('is zero of zero without addressed people', () => {
    expect(readStatusSummary([], new Map(), null)).toEqual({ addressedCount: 0, openedCount: 0, notOpenedIds: [] })
  })
})

describe('the children a guardian is named with', () => {
  it('inverts ward → guardians for the wanted guardians only, each ward once', () => {
    const guardiansByWard = new Map([
      ['kid1', ['mum', 'dad']],
      ['kid2', ['mum', 'mum']],
      ['kid3', ['other']],
    ])
    expect(wardsByGuardian(guardiansByWard, ['mum', 'dad'])).toEqual(
      new Map([
        ['mum', ['kid1', 'kid2']],
        ['dad', ['kid1']],
      ]),
    )
    expect(wardsByGuardian(guardiansByWard, [])).toEqual(new Map())
  })
})

describe('the order of the list', () => {
  it('sorts by name, unnamed last, then by id', () => {
    const rows = [
      { personId: '3', name: null },
      { personId: '2', name: 'Zofia' },
      { personId: '5', name: null },
      { personId: '1', name: 'Adam' },
      { personId: '4', name: 'Adam' },
    ]
    expect(byName(rows).map((row) => row.personId)).toEqual(['1', '4', '2', '3', '5'])
    expect(
      byName([
        { personId: 'b', name: 'Ola' },
        { personId: 'a', name: null },
      ]).map((row) => row.personId),
    ).toEqual(['b', 'a'])
  })

  it('breaks a tie between names the locale compares equal by id', () => {
    const composed = 'Józef'
    const decomposed = 'Jo\u0301zef'
    expect(composed.localeCompare(decomposed)).toBe(0)
    expect(
      byName([
        { personId: 'b', name: composed },
        { personId: 'a', name: decomposed },
      ]).map((row) => row.personId),
    ).toEqual(['a', 'b'])
  })
})
