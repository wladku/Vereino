import { describe, expect, it } from '@jest/globals'
import { instantLabel } from '../import-display'

describe('instantLabel (#1984)', () => {
  // Midday UTC keeps the calendar day the same in any time zone the tests run in.
  const at = '2026-12-25T12:15:39Z'

  it('formats the instant in Polish when the UI is in Polish', () => {
    expect(instantLabel(at, 'pl')).toMatch(/^25\.12\.2026, \d{2}:15$/)
  })

  it('formats the instant in English when the UI is in English', () => {
    expect(instantLabel(at, 'en')).toMatch(/^12\/25\/2026, \d{1,2}:15\s?[AP]M$/)
  })

  it('shows no seconds', () => {
    expect(instantLabel(at, 'pl')).not.toContain(':39')
  })

  it('is empty for no value', () => {
    expect(instantLabel(null, 'pl')).toBe('')
    expect(instantLabel('', 'en')).toBe('')
  })
})
