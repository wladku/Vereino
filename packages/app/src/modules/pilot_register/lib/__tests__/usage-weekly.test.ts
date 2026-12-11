import { describe, expect, it } from '@jest/globals'
import type { UsageRow } from '../usage-periods'
import { isoWeekOf, summaryWeek, weeklyLine, weeklyLines, weeklySummaryKey, type WeeklyRow } from '../usage-weekly'

describe('isoWeekOf', () => {
  it('names the ISO 8601 week, also across the turn of the year', () => {
    expect(isoWeekOf('2027-03-14')).toBe('2027-W10')
    expect(isoWeekOf('2027-03-15')).toBe('2027-W11')
    expect(isoWeekOf('2027-01-03')).toBe('2026-W53')
    expect(isoWeekOf('2027-01-04')).toBe('2027-W01')
    expect(isoWeekOf('2025-12-29')).toBe('2026-W01')
  })
})

describe('summaryWeek and weeklySummaryKey', () => {
  it('covers the 7 days ending yesterday and is keyed by that week', () => {
    expect(summaryWeek('2027-03-15')).toEqual({ from: '2027-03-08', to: '2027-03-14', isoWeek: '2027-W10' })
    expect(weeklySummaryKey('op', '2027-W10')).toBe('usage-weekly:op:2027-W10')
  })
})

const week = summaryWeek('2027-03-15')
const row: WeeklyRow = {
  id: 'p1',
  clubName: 'UKS Orlik',
  counted: true,
  stagingPilot: false,
  status: 'pilot',
  clubDeleted: false,
  quietSince: null,
}
const usage: UsageRow[] = [
  { day: '2027-03-14', metric: 'signins_7d.any', value: 23 },
  { day: '2027-03-12', metric: 'signins_7d.any', value: 30 },
  { day: '2027-03-07', metric: 'signins_7d.any', value: 20 },
  { day: '2027-03-14', metric: 'sessions.held', value: 2 },
  { day: '2027-03-08', metric: 'sessions.held', value: 7 },
  { day: '2027-03-07', metric: 'sessions.held', value: 100 },
  { day: '2027-03-10', metric: 'sessions.attendance_recorded', value: 8 },
]

describe('weeklyLine', () => {
  it('reads the latest active count with its trend and sums the sessions of the week', () => {
    expect(weeklyLine(row, usage, week)).toEqual({
      clubName: 'UKS Orlik',
      group: 'pilot',
      active7d: 23,
      trend: 'up',
      trendPercent: 15,
      sessionsHeld: 9,
      sessionsAttendance: 8,
      quietSince: null,
    })
  })

  it('shows gaps without data', () => {
    expect(weeklyLine({ ...row, counted: false, stagingPilot: true }, [], week)).toEqual({
      clubName: 'UKS Orlik',
      group: 'staging_pilot',
      active7d: null,
      trend: null,
      trendPercent: null,
      sessionsHeld: null,
      sessionsAttendance: null,
      quietSince: null,
    })
  })
})

describe('weeklyLines', () => {
  const rows: WeeklyRow[] = [
    { ...row, id: 'a', clubName: 'Orlik' },
    { ...row, id: 'b', clubName: 'Delfin', status: 'paid', quietSince: '2027-03-02' },
    { ...row, id: 'c', clubName: 'Opatkowianka', counted: false, stagingPilot: true },
    { ...row, id: 'd', clubName: 'Victoria', counted: false },
    { ...row, id: 'e', clubName: 'Gone', clubDeleted: true },
    { ...row, id: 'f', clubName: 'Atlas' },
  ]

  it('lists counted rows and staging pilots, quiet first, then by group and name', () => {
    const lines = weeklyLines(rows, new Map([['a', usage]]), week, true)
    expect(lines.map((line) => line.clubName)).toEqual(['Delfin', 'Atlas', 'Orlik', 'Opatkowianka'])
    expect(lines[2].active7d).toBe(23)
  })

  it('lists only the staging pilots where the register does not act', () => {
    expect(weeklyLines(rows, new Map(), week, false).map((line) => line.clubName)).toEqual(['Opatkowianka'])
  })
})
