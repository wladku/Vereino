import { describe, expect, it } from '@jest/globals'
import { formatCalendarDate, formatOptionalCalendarDate } from '../display-format'

describe('formatCalendarDate', () => {
  it('shows the weekday, the day, the month and the year in the reader language', () => {
    expect(formatCalendarDate('2026-12-15', 'pl')).toBe('wt., 15 gru 2026')
    expect(formatCalendarDate('2027-02-23', 'en')).toBe('Tue, Feb 23, 2027')
  })

  it('keeps the calendar day whatever the time zone of the reader', () => {
    expect(formatCalendarDate('2026-01-01', 'en')).toBe('Thu, Jan 1, 2026')
  })

  it('returns anything that is no calendar date as it is', () => {
    expect(formatCalendarDate('soon', 'pl')).toBe('soon')
    expect(formatCalendarDate('2026-13-45', 'pl')).toBe('2026-13-45')
  })
})

describe('formatOptionalCalendarDate', () => {
  it('formats a present date', () => {
    expect(formatOptionalCalendarDate('2026-12-15', 'en', 'open')).toBe('Tue, Dec 15, 2026')
  })

  it('shows the fallback for a missing date', () => {
    expect(formatOptionalCalendarDate(null, 'en', 'open')).toBe('open')
    expect(formatOptionalCalendarDate(undefined, 'pl', '—')).toBe('—')
    expect(formatOptionalCalendarDate('', 'pl', '—')).toBe('—')
  })
})
