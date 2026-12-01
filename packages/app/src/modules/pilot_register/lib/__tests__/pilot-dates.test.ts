import { describe, expect, it } from '@jest/globals'
import {
  addDays,
  daysBetween,
  daysLeft,
  effectiveFirstPaidMonth,
  extendedDates,
  firstPaidMonthAfter,
  isFirstOfMonth,
  lengthReaching,
  pilotEndDate,
  priceGuaranteedUntil,
  storedEndDate,
} from '../pilot-dates'

describe('pilotEndDate', () => {
  it('ends the day before the same day of the month', () => {
    expect(pilotEndDate('2027-01-15', 3)).toBe('2027-04-14')
    expect(pilotEndDate('2027-01-28', 1)).toBe('2027-02-27')
    expect(pilotEndDate('2027-01-15', 6)).toBe('2027-07-14')
  })

  it('clamps to the last day of a shorter month', () => {
    expect(pilotEndDate('2027-01-29', 1)).toBe('2027-02-28')
    expect(pilotEndDate('2027-01-30', 1)).toBe('2027-02-28')
    expect(pilotEndDate('2027-01-31', 1)).toBe('2027-02-28')
    expect(pilotEndDate('2027-03-31', 1)).toBe('2027-04-30')
  })

  it('handles leap years and year ends', () => {
    expect(pilotEndDate('2028-01-29', 1)).toBe('2028-02-28')
    expect(pilotEndDate('2028-01-30', 1)).toBe('2028-02-29')
    expect(pilotEndDate('2026-11-01', 3)).toBe('2027-01-31')
    expect(pilotEndDate('2027-12-15', 36)).toBe('2030-12-14')
  })

  it('refuses a value that is not a calendar date', () => {
    expect(() => pilotEndDate('2027-02-30', 1)).toThrow(RangeError)
  })
})

describe('first paid month and price guarantee', () => {
  it('starts the month after the end month', () => {
    expect(firstPaidMonthAfter('2027-04-14')).toBe('2027-05-01')
    expect(firstPaidMonthAfter('2027-03-31')).toBe('2027-04-01')
    expect(firstPaidMonthAfter('2027-12-31')).toBe('2028-01-01')
  })

  it('guarantees the price until the last day of the 12th month', () => {
    expect(priceGuaranteedUntil('2027-05-01')).toBe('2028-04-30')
    expect(priceGuaranteedUntil('2027-08-01')).toBe('2028-07-31')
    expect(priceGuaranteedUntil('2027-03-01')).toBe('2028-02-29')
  })

  it('prefers the operator month only when overridden', () => {
    expect(effectiveFirstPaidMonth('2027-04-14', '2027-07-01', true)).toBe('2027-07-01')
    expect(effectiveFirstPaidMonth('2027-04-14', '2027-07-01', false)).toBe('2027-05-01')
    expect(effectiveFirstPaidMonth('2027-04-14', null, true)).toBe('2027-05-01')
    expect(effectiveFirstPaidMonth(null, null, false)).toBeNull()
  })
})

describe('day arithmetic', () => {
  it('adds days and counts between dates', () => {
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
    expect(daysBetween('2027-03-25', '2027-04-14')).toBe(20)
    expect(daysBetween('2027-04-14', '2027-03-25')).toBe(-20)
  })

  it('reports days left or null without an end', () => {
    expect(daysLeft('2027-04-14', '2027-04-14')).toBe(0)
    expect(daysLeft('2027-04-14', '2027-04-16')).toBe(-2)
    expect(daysLeft(null, '2027-04-14')).toBeNull()
  })

  it('recognises the first day of a month', () => {
    expect(isFirstOfMonth('2027-05-01')).toBe(true)
    expect(isFirstOfMonth('2027-05-02')).toBe(false)
    expect(isFirstOfMonth('2027-13-01')).toBe(false)
    expect(isFirstOfMonth(42)).toBe(false)
  })
})

describe('lengths and extensions', () => {
  it('stores an end only with a start', () => {
    expect(storedEndDate('2027-01-15', 3)).toBe('2027-04-14')
    expect(storedEndDate(null, 3)).toBeNull()
  })

  it('finds the length that reaches an end', () => {
    expect(lengthReaching('2027-01-15', '2027-04-14')).toBe(3)
    expect(lengthReaching('2027-01-15', '2027-04-15')).toBe(4)
    expect(lengthReaching('2027-01-15', '2027-01-20')).toBe(1)
  })

  it('adds months while the end is not passed', () => {
    const current = { startDate: '2027-01-15', lengthMonths: 3, endDate: '2027-04-14' }
    expect(extendedDates(current, 1, '2027-04-14')).toEqual({ lengthMonths: 4, endDate: '2027-05-14' })
    expect(extendedDates({ ...current, endDate: null }, 2, '2027-03-01')).toEqual({
      lengthMonths: 5,
      endDate: '2027-06-14',
    })
  })

  it('counts from today once the end has passed', () => {
    const current = { startDate: '2027-01-15', lengthMonths: 3, endDate: '2027-04-14' }
    expect(extendedDates(current, 1, '2027-05-02')).toEqual({ lengthMonths: 5, endDate: '2027-06-01' })
  })

  it('extends nothing without a start', () => {
    expect(extendedDates({ startDate: null, lengthMonths: 3, endDate: null }, 1, '2027-05-02')).toBeNull()
  })
})
