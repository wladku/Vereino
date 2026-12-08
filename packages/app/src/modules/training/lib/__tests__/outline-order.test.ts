import { describe, expect, it } from '@jest/globals'
import { compareSessionOrder, pageOfIds, sessionOrderedIds, type SessionOrderRow } from '../outline-order'

const TODAY = '2026-12-07'

const row = (id: string, sessionDate: string | null, updatedAt: string | null = null): SessionOrderRow => ({
  id,
  sessionDate,
  updatedAt,
})

describe('sessionOrderedIds (#1270)', () => {
  it('lists today and the upcoming sessions ascending, then the past ones most recent first, then the rest', () => {
    const rows = [
      row('past-old', '2026-11-02'),
      row('own-old', null, '2026-10-01T10:00:00.000Z'),
      row('next-week', '2026-12-14'),
      row('today', TODAY),
      row('own-new', null, '2026-12-01T10:00:00.000Z'),
      row('yesterday', '2026-12-06'),
      row('tomorrow', '2026-12-08'),
      row('own-never', null, null),
    ]
    expect(sessionOrderedIds(rows, TODAY)).toEqual([
      'today',
      'tomorrow',
      'next-week',
      'yesterday',
      'past-old',
      'own-new',
      'own-old',
      'own-never',
    ])
  })

  it('breaks ties by id whatever the input order, so two loads agree', () => {
    const copies = [row('c', '2026-12-08'), row('a', '2026-12-08'), row('b', '2026-12-08')]
    const past = [row('z', '2026-12-01'), row('y', '2026-12-01')]
    const own = [row('q', null, '2026-12-01T10:00:00.000Z'), row('p', null, '2026-12-01T10:00:00.000Z')]
    const all = [...copies, ...past, ...own]
    expect(sessionOrderedIds(all, TODAY)).toEqual(['a', 'b', 'c', 'y', 'z', 'p', 'q'])
    expect(sessionOrderedIds([...all].reverse(), TODAY)).toEqual(['a', 'b', 'c', 'y', 'z', 'p', 'q'])
  })

  it('keeps the input untouched', () => {
    const rows = [row('b', '2026-12-09'), row('a', '2026-12-08')]
    sessionOrderedIds(rows, TODAY)
    expect(rows.map((r) => r.id)).toEqual(['b', 'a'])
  })
})

describe('compareSessionOrder', () => {
  it('answers 0 only for the same row', () => {
    const a = row('a', TODAY)
    expect(compareSessionOrder(a, a, TODAY)).toBe(0)
    expect(compareSessionOrder(a, row('b', TODAY), TODAY)).toBeLessThan(0)
    expect(compareSessionOrder(row('x', null), row('x', '2026-12-01'), TODAY)).toBeGreaterThan(0)
    const changed = row('m', null, '2026-12-01T10:00:00.000Z')
    const never = row('n', null, null)
    expect(compareSessionOrder(changed, never, TODAY)).toBeLessThan(0)
    expect(compareSessionOrder(never, changed, TODAY)).toBeGreaterThan(0)
  })
})

describe('pageOfIds', () => {
  it('slices one page from 1', () => {
    const ids = ['a', 'b', 'c', 'd', 'e']
    expect(pageOfIds(ids, 1, 2)).toEqual(['a', 'b'])
    expect(pageOfIds(ids, 3, 2)).toEqual(['e'])
    expect(pageOfIds(ids, 4, 2)).toEqual([])
  })
})
