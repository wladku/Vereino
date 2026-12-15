import { describe, expect, it } from '@jest/globals'
import { PUBLIC_NOTES_MAX, normalizePublicNotes, publicNotesError } from '../public-notes'

// #1576: the organiser's public notes on a one-off event (P-06).
describe('normalizePublicNotes', () => {
  it('keeps undefined (not submitted) and null', () => {
    expect(normalizePublicNotes(undefined)).toBeUndefined()
    expect(normalizePublicNotes(null)).toBeNull()
  })

  it('trims the text and stores an empty one as null', () => {
    expect(normalizePublicNotes('  Entry free\n')).toBe('Entry free')
    expect(normalizePublicNotes('   \n\t ')).toBeNull()
    expect(normalizePublicNotes('')).toBeNull()
  })

  it('writes every line break as \\n', () => {
    expect(normalizePublicNotes('Start 10:00\r\nEntry 5 zł\rSign up at the desk')).toBe(
      'Start 10:00\nEntry 5 zł\nSign up at the desk',
    )
  })
})

describe('publicNotesError', () => {
  it('accepts no notes on any activity', () => {
    expect(publicNotesError(null, null)).toBeNull()
    expect(publicNotesError(null, 'FREQ=WEEKLY;BYDAY=TU')).toBeNull()
  })

  it('accepts notes up to the limit on a one-off event', () => {
    expect(publicNotesError('x'.repeat(PUBLIC_NOTES_MAX), null)).toBeNull()
  })

  it('refuses notes above the limit', () => {
    expect(publicNotesError('x'.repeat(PUBLIC_NOTES_MAX + 1), null)).toBe('public_notes_too_long')
    expect(publicNotesError('x'.repeat(PUBLIC_NOTES_MAX + 1), 'FREQ=WEEKLY;BYDAY=TU')).toBe('public_notes_too_long')
  })

  it('refuses notes on a recurring activity', () => {
    expect(publicNotesError('Entry free', 'FREQ=WEEKLY;BYDAY=TU')).toBe('public_notes_requires_one_off')
  })
})
