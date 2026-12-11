import { describe, expect, it } from '@jest/globals'
import type { UsageRow } from '../usage-periods'
import { SUMMARY_GROUPS, clubHeadline, median, summarizeGroups, summaryPeriod, type SummaryRow } from '../usage-summary'

describe('summaryPeriod', () => {
  it('is the last 7 or 30 days ending yesterday, or a calendar month', () => {
    expect(summaryPeriod('7d', '2027-03-15')).toEqual({ from: '2027-03-08', to: '2027-03-14' })
    expect(summaryPeriod('30d', '2027-03-15')).toEqual({ from: '2027-02-13', to: '2027-03-14' })
    expect(summaryPeriod('month', '2027-03-15', '2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' })
    expect(summaryPeriod('month', '2027-12-15')).toEqual({ from: '2027-12-01', to: '2027-12-31' })
  })
})

describe('median', () => {
  it('ignores absent values and averages the middle pair', () => {
    expect(median([])).toBeNull()
    expect(median([null])).toBeNull()
    expect(median([5, null, 1, 3])).toBe(3)
    expect(median([4, 1, 2, 10])).toBe(3)
    expect(median([1, 2])).toBe(1.5)
  })
})

const week = { from: '2027-03-08', to: '2027-03-14' }
const rowsA: UsageRow[] = [
  { day: '2027-03-14', metric: 'signins_7d.any', value: 20 },
  { day: '2027-03-10', metric: 'sessions.held', value: 4 },
  { day: '2027-03-11', metric: 'sessions.held', value: 6 },
  { day: '2027-03-11', metric: 'sessions.attendance_recorded', value: 5 },
  { day: '2027-03-12', metric: 'payments.recorded', value: 3 },
  { day: '2027-03-12', metric: 'messages.staff', value: 2 },
  { day: '2027-03-13', metric: 'messages.family', value: 1 },
]

describe('clubHeadline', () => {
  it('reads the headline values of one club over the period', () => {
    expect(clubHeadline(rowsA, week)).toEqual({
      active7d: 20,
      sessionsPerWeek: 10,
      attendanceShare: 50,
      paymentsPerWeek: 3,
      messagesPerWeek: 3,
    })
  })

  it('scales sums to a week over a longer period and keeps gaps', () => {
    const month = { from: '2027-02-13', to: '2027-03-14' }
    expect(clubHeadline(rowsA, month)).toMatchObject({ sessionsPerWeek: 2.3, paymentsPerWeek: 0.7 })
    expect(clubHeadline([], week)).toEqual({
      active7d: null,
      sessionsPerWeek: null,
      attendanceShare: null,
      paymentsPerWeek: null,
      messagesPerWeek: null,
    })
    // No session held: no share.
    expect(clubHeadline([{ day: '2027-03-10', metric: 'sessions.held', value: 0 }], week).attendanceShare).toBeNull()
  })
})

describe('summarizeGroups', () => {
  const rows: SummaryRow[] = [
    { id: 'a', counted: true, stagingPilot: false, status: 'pilot' },
    { id: 'b', counted: true, stagingPilot: false, status: 'pilot' },
    { id: 'c', counted: false, stagingPilot: true, status: 'pilot' },
    { id: 'd', counted: false, stagingPilot: false, status: 'pilot' },
  ]

  it('compares every group with medians over its watched clubs; never the unmarked not counted rows', () => {
    const groups = summarizeGroups(rows, new Map([['a', rowsA]]), week)
    expect(groups.map((entry) => entry.group)).toEqual([...SUMMARY_GROUPS])
    expect(groups.find((entry) => entry.group === 'pilot')).toEqual({
      group: 'pilot',
      clubs: 2,
      active7d: 20,
      sessionsPerWeek: 10,
      attendanceShare: 50,
      paymentsPerWeek: 3,
      messagesPerWeek: 3,
    })
    expect(groups.find((entry) => entry.group === 'staging_pilot')).toMatchObject({ clubs: 1, active7d: null })
    expect(groups.find((entry) => entry.group === 'paid')).toMatchObject({ clubs: 0, sessionsPerWeek: null })
  })
})
