import { describe, expect, it } from '@jest/globals'
import { USAGE_METRIC_KEYS } from '@vereino/core'
import { USAGE_RANGE_MAX_DAYS, periodStart, usagePeriods, usageRange, usageSeries } from '../usage-detail'

describe('usageRange', () => {
  it('defaults to the last 90 days ending yesterday', () => {
    expect(usageRange('2027-03-15')).toEqual({ ok: true, range: { from: '2026-12-15', to: '2027-03-14' } })
    expect(usageRange('2027-03-15', undefined, '2027-03-31')).toEqual({
      ok: true,
      range: { from: '2027-01-01', to: '2027-03-31' },
    })
  })

  it('takes both bounds up to 400 days; refuses a reversed or longer range', () => {
    expect(USAGE_RANGE_MAX_DAYS).toBe(400)
    expect(usageRange('2027-03-15', '2027-03-01', '2027-03-01')).toEqual({
      ok: true,
      range: { from: '2027-03-01', to: '2027-03-01' },
    })
    expect(usageRange('2027-03-15', '2027-03-02', '2027-03-01')).toEqual({ ok: false, reason: 'invalid' })
    expect(usageRange('2027-03-15', '2026-02-01', '2027-03-08')).toEqual({ ok: false, reason: 'too_long' })
  })
})

describe('periodStart and usagePeriods', () => {
  it('starts a period on the day, the ISO week’s Monday or the month’s first day', () => {
    expect(periodStart('2027-03-17', 'day')).toBe('2027-03-17')
    expect(periodStart('2027-03-17', 'week')).toBe('2027-03-15')
    expect(periodStart('2027-03-21', 'week')).toBe('2027-03-15')
    expect(periodStart('2027-03-17', 'month')).toBe('2027-03-01')
  })

  it('covers the range with periods clipped to it', () => {
    expect(usagePeriods({ from: '2027-03-17', to: '2027-03-18' }, 'day')).toEqual([
      { label: '2027-03-17', from: '2027-03-17', to: '2027-03-17' },
      { label: '2027-03-18', from: '2027-03-18', to: '2027-03-18' },
    ])
    expect(usagePeriods({ from: '2027-03-17', to: '2027-03-29' }, 'week')).toEqual([
      { label: '2027-03-15', from: '2027-03-17', to: '2027-03-21' },
      { label: '2027-03-22', from: '2027-03-22', to: '2027-03-28' },
      { label: '2027-03-29', from: '2027-03-29', to: '2027-03-29' },
    ])
    expect(usagePeriods({ from: '2027-01-20', to: '2027-02-03' }, 'month')).toEqual([
      { label: '2027-01-01', from: '2027-01-20', to: '2027-01-31' },
      { label: '2027-02-01', from: '2027-02-01', to: '2027-02-03' },
    ])
  })
})

describe('usageSeries', () => {
  it('folds every catalogue metric per period with gaps as null', () => {
    const periods = usagePeriods({ from: '2027-03-15', to: '2027-03-28' }, 'week')
    const series = usageSeries(
      [
        { day: '2027-03-15', metric: 'sessions.held', value: 2 },
        { day: '2027-03-16', metric: 'sessions.held', value: 3 },
        { day: '2027-03-15', metric: 'signins_7d.any', value: 9 },
        { day: '2027-03-17', metric: 'signins_7d.any', value: 11 },
      ],
      periods,
    )
    expect(Object.keys(series)).toEqual([...USAGE_METRIC_KEYS])
    expect(series['sessions.held']).toEqual([
      { period: '2027-03-15', value: 5 },
      { period: '2027-03-22', value: null },
    ])
    expect(series['signins_7d.any']).toEqual([
      { period: '2027-03-15', value: 11 },
      { period: '2027-03-22', value: null },
    ])
  })
})
