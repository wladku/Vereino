import { describe, expect, it } from '@jest/globals'
import { TREND_THRESHOLD_PERCENT, usageTrend } from '../usage-trend'

describe('usageTrend', () => {
  it('has no trend without both values or when both are 0', () => {
    expect(usageTrend(null, 3)).toBeNull()
    expect(usageTrend(3, null)).toBeNull()
    expect(usageTrend(0, 0)).toBeNull()
  })

  it('is up at +10 % or more, down at −10 % or less, flat between', () => {
    expect(TREND_THRESHOLD_PERCENT).toBe(10)
    expect(usageTrend(11, 10)).toEqual({ direction: 'up', percent: 10 })
    expect(usageTrend(9, 10)).toEqual({ direction: 'down', percent: -10 })
    expect(usageTrend(31, 30)).toEqual({ direction: 'flat', percent: 3 })
    expect(usageTrend(4, 0)).toEqual({ direction: 'up', percent: 100 })
    expect(usageTrend(0, 5)).toEqual({ direction: 'down', percent: -100 })
  })
})
