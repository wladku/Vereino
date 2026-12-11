import { describe, expect, it } from '@jest/globals'
import { foldMetric, latestDay, valueOn, type UsageRow } from '../usage-periods'

const rows: UsageRow[] = [
  { day: '2027-03-01', metric: 'sessions.held', value: 2 },
  { day: '2027-03-02', metric: 'sessions.held', value: 3 },
  { day: '2027-03-05', metric: 'sessions.held', value: 4 },
  { day: '2027-03-01', metric: 'signins_7d.any', value: 10 },
  { day: '2027-03-03', metric: 'signins_7d.any', value: 12 },
  { day: '2027-03-02', metric: 'signins_7d.any', value: 11 },
]

describe('foldMetric', () => {
  it('sums an event metric over the period', () => {
    expect(foldMetric(rows, 'sessions.held', { from: '2027-03-01', to: '2027-03-02' })).toBe(5)
    expect(foldMetric(rows, 'sessions.held', { from: '2027-03-01', to: '2027-03-31' })).toBe(9)
  })

  it('takes the last day of a rolling metric in the period', () => {
    expect(foldMetric(rows, 'signins_7d.any', { from: '2027-03-01', to: '2027-03-31' })).toBe(12)
    expect(foldMetric(rows, 'signins_7d.any', { from: '2027-03-01', to: '2027-03-02' })).toBe(11)
  })

  it('is null without a row in the period or for an unknown key', () => {
    expect(foldMetric(rows, 'sessions.held', { from: '2027-03-03', to: '2027-03-04' })).toBeNull()
    expect(foldMetric(rows, 'person.id', { from: '2027-03-01', to: '2027-03-31' })).toBeNull()
  })
})

describe('latestDay and valueOn', () => {
  it('finds the latest day and a value on a day', () => {
    expect(latestDay(rows)).toBe('2027-03-05')
    expect(latestDay([])).toBeNull()
    expect(valueOn(rows, 'signins_7d.any', '2027-03-02')).toBe(11)
    expect(valueOn(rows, 'signins_7d.any', '2027-03-05')).toBeNull()
  })
})
