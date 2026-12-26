import { describe, expect, it } from '@jest/globals'
import {
  isCalendarMonth,
  monthOf,
  monthRange,
  sessionCoverage,
  shiftMonth,
  weekRange,
  weekStartOf,
  type CoverageOutline,
  type CoverageSession,
} from '../coverage'

describe('calendar months (#2026)', () => {
  it('accepts YYYY-MM only', () => {
    expect(isCalendarMonth('2026-11')).toBe(true)
    expect(isCalendarMonth('2026-13')).toBe(false)
    expect(isCalendarMonth('2026-00')).toBe(false)
    expect(isCalendarMonth('2026-1')).toBe(false)
    expect(isCalendarMonth(202611)).toBe(false)
  })

  it('spans the whole month, February of a leap year included', () => {
    expect(monthRange('2026-11')).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(monthRange('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' })
  })

  it('keeps the months of a daylight-saving change whole (the windows are club-calendar days)', () => {
    expect(monthRange('2026-03')).toEqual({ from: '2026-03-01', to: '2026-03-31' })
    expect(monthRange('2026-10')).toEqual({ from: '2026-10-01', to: '2026-10-31' })
    expect(monthOf('2026-03-29')).toBe('2026-03')
    expect(monthOf('2026-10-25')).toBe('2026-10')
  })

  it('refuses a malformed month or day', () => {
    expect(() => monthRange('2026-13')).toThrow(RangeError)
    expect(() => monthOf('2026-11')).toThrow(RangeError)
  })

  it('shifts months across a year end both ways', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
    expect(shiftMonth('2026-05', 0)).toBe('2026-05')
  })
})

describe('calendar weeks (#2026)', () => {
  it('runs Monday to Sunday', () => {
    expect(weekStartOf('2026-12-21')).toBe('2026-12-21')
    expect(weekStartOf('2026-12-26')).toBe('2026-12-21')
    expect(weekStartOf('2026-12-27')).toBe('2026-12-21')
    expect(weekRange('2026-12-31')).toEqual({ from: '2026-12-28', to: '2027-01-03' })
  })
})

type Session = CoverageSession & { label: string }

const session = (id: string, startAt: string, status = 'planned', activityId = 'series-a'): Session => ({
  id,
  activityId,
  status,
  startAt,
  label: id,
})

const outline = (id: string): CoverageOutline => ({ id, topic: `Topic ${id}` })

describe('sessionCoverage (#2026)', () => {
  it('counts own outlines, series outlines and missing ones, and lists cancelled sessions apart', () => {
    const sessions = [
      session('s3', '2026-11-12T16:00:00.000Z'),
      session('s1', '2026-11-05T16:00:00.000Z'),
      session('s2', '2026-11-08T16:00:00.000Z', 'done', 'one-off'),
      session('s4', '2026-11-19T16:00:00.000Z', 'cancelled'),
      session('s5', '2026-11-26T16:00:00.000Z', 'planned', 'one-off'),
    ]
    const coverage = sessionCoverage(
      sessions,
      new Map([
        ['s1', outline('o1')],
        ['s2', outline('o2')],
        ['s4', outline('o4')],
      ]),
      new Map([['series-a', outline('series')]]),
    )
    expect(coverage.rows.map((row) => [row.session.id, row.outline?.id ?? null, row.outline?.source ?? null])).toEqual([
      ['s1', 'o1', 'session'],
      ['s2', 'o2', 'session'],
      ['s3', 'series', 'series'],
      ['s5', null, null],
    ])
    expect(coverage.rows[2]?.outline?.topic).toBe('Topic series')
    expect(coverage.cancelled.map((row) => row.id)).toEqual(['s4'])
    expect(coverage.counts).toEqual({ sessions: 4, covered: 3, missing: 1, cancelled: 1 })
  })

  it('orders sessions of the same start by id and keeps an empty month empty', () => {
    const at = '2026-11-05T16:00:00.000Z'
    const coverage = sessionCoverage([session('b', at), session('a', at), session('a', at)], new Map(), new Map())
    expect(coverage.rows.map((row) => row.session.id)).toEqual(['a', 'a', 'b'])
    expect(sessionCoverage([], new Map(), new Map()).counts).toEqual({
      sessions: 0,
      covered: 0,
      missing: 0,
      cancelled: 0,
    })
  })
})
