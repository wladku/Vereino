import { describe, expect, it } from '@jest/globals'
import { previousMonth, sameTierLabel, sortTiers, tierConflict, tierFor } from '../tiers'

describe('tierFor', () => {
  const tiers = [
    { label: 'M', minActivePlayers: 30 },
    { label: 'S', minActivePlayers: 0 },
    { label: 'L', minActivePlayers: 80 },
  ]

  it('picks the tier with the highest threshold not above the count', () => {
    expect(tierFor(0, tiers)).toBe('S')
    expect(tierFor(29, tiers)).toBe('S')
    expect(tierFor(30, tiers)).toBe('M')
    expect(tierFor(79, tiers)).toBe('M')
    expect(tierFor(500, tiers)).toBe('L')
  })

  it('answers null without tiers or when every threshold is above the count', () => {
    expect(tierFor(10, [])).toBeNull()
    expect(tierFor(10, [{ label: 'M', minActivePlayers: 30 }])).toBeNull()
  })
})

describe('sortTiers', () => {
  it('orders by threshold, then label', () => {
    const sorted = sortTiers([
      { label: 'b', minActivePlayers: 5 },
      { label: 'a', minActivePlayers: 5 },
      { label: 'z', minActivePlayers: 0 },
    ])
    expect(sorted.map((tier) => tier.label)).toEqual(['z', 'a', 'b'])
  })
})

describe('sameTierLabel', () => {
  it('compares trimmed and case-insensitive', () => {
    expect(sameTierLabel(' m ', 'M')).toBe(true)
    expect(sameTierLabel('M', 'L')).toBe(false)
  })
})

describe('tierConflict', () => {
  const others = [
    { id: 'a', label: 'S', minActivePlayers: 0 },
    { id: 'b', label: 'M', minActivePlayers: 30 },
  ]

  it('finds a duplicate label or threshold', () => {
    expect(tierConflict({ label: 'm', minActivePlayers: 40 }, others)).toBe('label')
    expect(tierConflict({ label: 'L', minActivePlayers: 30 }, others)).toBe('minActivePlayers')
    expect(tierConflict({ label: 'L', minActivePlayers: 80 }, others)).toBeNull()
  })

  it('ignores the tier being edited', () => {
    expect(tierConflict({ id: 'b', label: 'M', minActivePlayers: 35 }, others)).toBeNull()
  })
})

describe('previousMonth', () => {
  it('counts the month before the month of today', () => {
    expect(previousMonth('2027-03-01')).toEqual({ month: '2027-02-01', from: '2027-02-01', to: '2027-02-28' })
    expect(previousMonth('2027-03-31')).toEqual({ month: '2027-02-01', from: '2027-02-01', to: '2027-02-28' })
  })

  it('handles leap years, 30-day months and the turn of the year', () => {
    expect(previousMonth('2028-03-02').to).toBe('2028-02-29')
    expect(previousMonth('2027-05-15')).toEqual({ month: '2027-04-01', from: '2027-04-01', to: '2027-04-30' })
    expect(previousMonth('2027-01-01')).toEqual({ month: '2026-12-01', from: '2026-12-01', to: '2026-12-31' })
  })

  it('refuses a value that is not a calendar date', () => {
    expect(() => previousMonth('2027-13-01x')).toThrow(RangeError)
  })
})
