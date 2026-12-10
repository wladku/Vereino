import { describe, expect, it } from '@jest/globals'
import { usageTrend } from '../usage-trend'

describe('usage trend (#1400)', () => {
  it('has no trend without both values or with two zeros', () => {
    expect(usageTrend(null, 3)).toBeNull()
    expect(usageTrend(3, null)).toBeNull()
    expect(usageTrend(0, 0)).toBeNull()
  })

  it('is up, down or flat around 10 %', () => {
    expect(usageTrend(11, 10)).toEqual({ direction: 'up', percent: 10 })
    expect(usageTrend(9, 10)).toEqual({ direction: 'down', percent: -10 })
    expect(usageTrend(102, 100)).toEqual({ direction: 'flat', percent: 2 })
    expect(usageTrend(0, 4)).toEqual({ direction: 'down', percent: -100 })
  })

  it('is up without a percent from zero', () => {
    expect(usageTrend(5, 0)).toEqual({ direction: 'up', percent: null })
  })
})
