import { describe, expect, it } from '@jest/globals'
import { isUpcoming, orderEvents, pageFrom, pageOf, pageOffset } from '../list'

const now = new Date('2026-12-05T12:00:00Z')

describe('orderEvents (M-OE1)', () => {
  it('lists upcoming events by start, then past events from the latest', () => {
    const events = [
      { id: 'past-old', startsAt: '2026-10-01T09:00:00Z', endsAt: '2026-10-01T12:00:00Z' },
      { id: 'later', startsAt: '2026-12-20T09:00:00Z', endsAt: '2026-12-20T12:00:00Z' },
      { id: 'b-undated', startsAt: null, endsAt: null },
      { id: 'running', startsAt: '2026-12-05T09:00:00Z', endsAt: '2026-12-05T13:00:00Z' },
      { id: 'a-undated', startsAt: null, endsAt: null },
      { id: 'past-new', startsAt: '2026-11-30T09:00:00Z', endsAt: '2026-11-30T12:00:00Z' },
      { id: 'later-twin', startsAt: '2026-12-20T09:00:00Z', endsAt: '2026-12-20T12:00:00Z' },
    ]
    expect(orderEvents(events, now).map((event) => event.id)).toEqual([
      'running',
      'later',
      'later-twin',
      'a-undated',
      'b-undated',
      'past-new',
      'past-old',
    ])
  })

  it('counts an event as upcoming until its end', () => {
    expect(isUpcoming({ id: 'x', startsAt: null, endsAt: '2026-12-05T12:00:00Z' }, now)).toBe(true)
    expect(isUpcoming({ id: 'x', startsAt: null, endsAt: '2026-12-05T11:59:59Z' }, now)).toBe(false)
  })
})

describe('pageOf', () => {
  it('cuts a page and counts the pages', () => {
    expect(pageOf([1, 2, 3, 4, 5], 2, 2)).toEqual({ items: [3, 4], total: 5, page: 2, pageSize: 2, totalPages: 3 })
    expect(pageOf([], 1, 20)).toEqual({ items: [], total: 0, page: 1, pageSize: 20, totalPages: 1 })
  })
})

describe('pageFrom and pageOffset (a page cut in SQL)', () => {
  it('keeps the cut items and counts the pages from the total', () => {
    expect(pageOffset(1, 50)).toBe(0)
    expect(pageOffset(3, 20)).toBe(40)
    expect(pageFrom(['a', 'b'], 42, 3, 20)).toEqual({
      items: ['a', 'b'],
      total: 42,
      page: 3,
      pageSize: 20,
      totalPages: 3,
    })
    expect(pageFrom([], 0, 1, 20)).toEqual({ items: [], total: 0, page: 1, pageSize: 20, totalPages: 1 })
  })
})
