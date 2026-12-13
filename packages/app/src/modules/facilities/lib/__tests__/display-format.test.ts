import { describe, expect, it } from '@jest/globals'
import {
  formatCalendarDate,
  formatMoney,
  formatRentalInstant,
  formatRentalPeriod,
  formatRentalSlot,
} from '../display-format'

const ZONE = 'Europe/Warsaw'

describe('formatRentalSlot', () => {
  it('shows the weekday, the day and the times in the club zone', () => {
    expect(formatRentalSlot('2026-12-15T18:30:00Z', '2026-12-15T20:00:00Z', ZONE, 'pl')).toBe('wt., 15 gru 19:30–21:00')
    expect(formatRentalSlot('2026-12-15T18:30:00Z', '2026-12-15T20:00:00Z', ZONE, 'en')).toBe('Tue, Dec 15 19:30–21:00')
  })

  it('names both days when the slot ends on a later club day', () => {
    expect(formatRentalSlot('2026-12-31T21:00:00Z', '2027-01-01T01:00:00Z', ZONE, 'pl')).toBe(
      'czw., 31 gru 22:00 – pt., 1 sty 02:00',
    )
  })

  it('is empty when an end is missing or invalid', () => {
    expect(formatRentalSlot(null, '2026-12-15T20:00:00Z', ZONE, 'pl')).toBe('')
    expect(formatRentalSlot('2026-12-15T18:30:00Z', 'not a date', ZONE, 'pl')).toBe('')
  })
})

describe('formatRentalPeriod', () => {
  const ISO_DATE = /\d{4}-\d{2}-\d{2}/

  it('shows a closure within one club day as a slot, no ISO date (#1532)', () => {
    for (const locale of ['pl', 'en']) {
      const label = formatRentalPeriod('2027-01-05T16:00:00Z', '2027-01-05T19:00:00Z', ZONE, locale)
      expect(label).toBe(locale === 'pl' ? 'wt., 5 sty 17:00–20:00' : 'Tue, Jan 5 17:00–20:00')
      expect(label).not.toMatch(ISO_DATE)
    }
  })

  it('names both days of a closure over several days', () => {
    expect(formatRentalPeriod('2027-01-05T16:00:00Z', '2027-01-07T19:00:00Z', ZONE, 'en')).toBe(
      'Tue, Jan 5 17:00 – Thu, Jan 7 20:00',
    )
  })

  it('shows the one known end, and nothing without either', () => {
    expect(formatRentalPeriod('2027-01-05T16:00:00Z', null, ZONE, 'en')).toBe('Tue, Jan 5 17:00')
    expect(formatRentalPeriod(undefined, '2027-01-05T19:00:00Z', ZONE, 'en')).toBe('Tue, Jan 5 20:00')
    expect(formatRentalPeriod(null, null, ZONE, 'en')).toBe('')
  })
})

describe('formatRentalInstant', () => {
  it('shows the weekday, the day and the time in the club zone', () => {
    expect(formatRentalInstant('2026-12-12T18:30:00Z', ZONE, 'pl')).toBe('sob., 12 gru 19:30')
  })

  it('is empty without an instant', () => {
    expect(formatRentalInstant(undefined, ZONE, 'en')).toBe('')
  })
})

describe('formatCalendarDate', () => {
  it('shows the weekday, the day, the month and the year', () => {
    expect(formatCalendarDate('2026-12-15', 'pl')).toBe('wt., 15 gru 2026')
    expect(formatCalendarDate('2027-02-23', 'en')).toBe('Tue, Feb 23, 2027')
  })

  it('returns anything that is no calendar date as it is', () => {
    expect(formatCalendarDate('soon', 'pl')).toBe('soon')
    expect(formatCalendarDate('2026-13-45', 'pl')).toBe('2026-13-45')
  })
})

describe('formatMoney', () => {
  it('formats minor units in the club currency for the locale', () => {
    expect(formatMoney(25000, 'PLN', 'pl')).toBe('250,00 zł')
    expect(formatMoney(25000, 'PLN', 'en')).toBe('PLN 250.00')
  })
})
