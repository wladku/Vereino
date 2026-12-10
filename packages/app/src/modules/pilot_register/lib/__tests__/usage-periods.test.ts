import { describe, expect, it } from '@jest/globals'
import { foldPeriod, lastOver, latestUsageDay, sumOver, type UsageDayRow } from '../usage-periods'

const ROWS: UsageDayRow[] = [
  { day: '2027-03-10', metric: 'sessions.held', value: 2 },
  { day: '2027-03-12', metric: 'sessions.held', value: 3 },
  { day: '2027-03-20', metric: 'sessions.held', value: 9 },
  { day: '2027-03-11', metric: 'signins_7d.any', value: 4 },
  { day: '2027-03-13', metric: 'signins_7d.any', value: 6 },
  { day: '2027-03-12', metric: 'signins_7d.any', value: 5 },
]
const WEEK = { from: '2027-03-09', to: '2027-03-15' }

describe('usage periods (#1400)', () => {
  it('sums event metrics over the period, null without a row', () => {
    expect(sumOver(ROWS, 'sessions.held', WEEK)).toBe(5)
    expect(sumOver(ROWS, 'messages.staff', WEEK)).toBeNull()
  })

  it('takes the last value of a rolling metric in the period', () => {
    expect(lastOver(ROWS, 'signins_7d.any', WEEK)).toEqual({ day: '2027-03-13', value: 6 })
    expect(lastOver(ROWS, 'signins_7d.any', { from: '2027-03-01', to: '2027-03-05' })).toBeNull()
  })

  it('folds every catalogue metric', () => {
    const folded = foldPeriod(ROWS, WEEK)
    expect(folded['sessions.held']).toBe(5)
    expect(folded['signins_7d.any']).toBe(6)
    expect(folded['payments.recorded']).toBeNull()
    expect(folded.staff_days_since_signin).toBeNull()
  })

  it('names the latest stored day', () => {
    expect(latestUsageDay(ROWS)).toBe('2027-03-20')
    expect(latestUsageDay([])).toBeNull()
  })
})
