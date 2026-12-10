import { describe, expect, it } from '@jest/globals'
import { sanitizeUsageCounts, usageCellKey, usageDaysToAsk, usageRowsOf } from '../usage-metrics'

describe('usage metric rules (#1400)', () => {
  it('keeps only owned catalogue keys with integers ≥ 0', () => {
    const result = sanitizeUsageCounts(
      {
        'sessions.held': 3,
        'sessions.cancelled': 0,
        'messages.staff': 2,
        'sessions.attendance_recorded': -1,
        'club_events.created': 1.5,
        'attendance.family_declarations': '4',
        personId: 7,
        'sessions.unknown': 1,
      },
      'activities',
      true,
    )
    expect(result.counts).toEqual({ 'sessions.held': 3, 'sessions.cancelled': 0 })
    expect(result.dropped.sort()).toEqual(
      [
        'attendance.family_declarations',
        'club_events.created',
        'messages.staff',
        'personId',
        'sessions.attendance_recorded',
        'sessions.unknown',
      ].sort(),
    )
  })

  it('drops rolling keys when only event metrics were asked, and values beyond the column', () => {
    expect(sanitizeUsageCounts({ 'accounts.any': 4 }, 'people', false)).toEqual({
      counts: {},
      dropped: ['accounts.any'],
    })
    expect(sanitizeUsageCounts({ 'accounts.any': 4 }, 'people', true).counts).toEqual({ 'accounts.any': 4 })
    expect(sanitizeUsageCounts({ 'charges.issued': 2 ** 31 }, 'payments', true).dropped).toEqual(['charges.issued'])
  })

  it('refuses an answer that is not an object', () => {
    expect(sanitizeUsageCounts(null, 'people', true)).toEqual({ counts: {}, dropped: ['<not an object>'] })
    expect(sanitizeUsageCounts([1], 'people', true).dropped).toEqual(['<not an object>'])
  })

  it('orders the rows of a day by the catalogue', () => {
    expect(usageRowsOf('2027-03-15', { 'payments.recorded': 2, 'sessions.held': 1 })).toEqual([
      { day: '2027-03-15', metric: 'sessions.held', value: 1 },
      { day: '2027-03-15', metric: 'payments.recorded', value: 2 },
    ])
  })

  it('asks event sources for each of the last 7 days without a row, yesterday with rolling', () => {
    const stored = new Set([
      usageCellKey('2027-03-14', 'sessions.cancelled'),
      usageCellKey('2027-03-10', 'messages.staff'),
    ])
    const asks = usageDaysToAsk('2027-03-16', 'activities', stored)
    expect(asks.map((ask) => ask.day)).toEqual([
      '2027-03-15',
      '2027-03-13',
      '2027-03-12',
      '2027-03-11',
      '2027-03-10',
      '2027-03-09',
    ])
    expect(asks[0].rolling).toBe(true)
    expect(asks[1].rolling).toBe(false)
    expect(usageDaysToAsk('2027-03-16', 'communication', stored)).toHaveLength(6)
  })

  it('asks the rolling source for yesterday only, and not again once measured', () => {
    expect(usageDaysToAsk('2027-03-16', 'people', new Set())).toEqual([{ day: '2027-03-15', rolling: true }])
    expect(usageDaysToAsk('2027-03-16', 'people', new Set([usageCellKey('2027-03-15', 'accounts.any')]))).toEqual([])
    expect(usageDaysToAsk('2027-03-16', 'payments', new Set(), 2)).toHaveLength(2)
  })
})
