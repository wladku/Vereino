import { describe, expect, it } from '@jest/globals'
import { sessionTitle } from '../session-title'

describe('sessionTitle', () => {
  it('adds the group when the activity name does not name it', () => {
    expect(sessionTitle('Trening', 'Żaki')).toBe('Trening · Żaki')
  })

  it('leaves the group out when the activity name already names it, whatever the case', () => {
    expect(sessionTitle('Trening: Żaki', 'Żaki')).toBe('Trening: Żaki')
    expect(sessionTitle('ŻAKI – trening', 'żaki')).toBe('ŻAKI – trening')
    expect(sessionTitle('Trening Orlików Młodszych', 'orlików młodszych')).toBe('Trening Orlików Młodszych')
    expect(sessionTitle('Żaki', ' Żaki ')).toBe('Żaki')
  })

  it('compares composed and decomposed Polish letters alike', () => {
    expect(sessionTitle('Trening: Żaki', 'Żaki')).toBe('Trening: Żaki')
  })

  it('needs the group as a whole word, not as part of a longer one', () => {
    expect(sessionTitle('U12 trening', 'U1')).toBe('U12 trening · U1')
    expect(sessionTitle('Żakiewicz', 'Żaki')).toBe('Żakiewicz · Żaki')
  })

  it('takes a group with regex characters literally', () => {
    expect(sessionTitle('Trening (U10+)', 'U10+')).toBe('Trening (U10+)')
    expect(sessionTitle('Trening U10', 'U1.')).toBe('Trening U10 · U1.')
  })

  it('falls back to whichever part is there, and to an empty string for none', () => {
    expect(sessionTitle(null, 'Żaki')).toBe('Żaki')
    expect(sessionTitle('Trening', null)).toBe('Trening')
    expect(sessionTitle('Trening', '  ')).toBe('Trening')
    expect(sessionTitle(undefined, undefined)).toBe('')
    expect(sessionTitle('', '')).toBe('')
  })
})
