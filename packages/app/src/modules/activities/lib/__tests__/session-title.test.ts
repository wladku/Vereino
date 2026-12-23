import { describe, expect, it } from '@jest/globals'
import { sessionGroupLine, sessionTitle } from '../session-title'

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

describe('sessionGroupLine', () => {
  it('shows the group when the activity name does not name it', () => {
    expect(sessionGroupLine('Trening', ' Żaki ')).toBe('Żaki')
  })

  it('stays empty when the activity name already names the group (#1907)', () => {
    const group = 'Żaki Starsze — rocznik 2018/2019 (grupa popołudniowa)'
    expect(sessionGroupLine(`Trening: ${group}`, group)).toBe('')
  })

  it('stays empty without an activity name (the title is the group) or without a group', () => {
    expect(sessionGroupLine(null, 'Żaki')).toBe('')
    expect(sessionGroupLine('  ', 'Żaki')).toBe('')
    expect(sessionGroupLine('Trening', null)).toBe('')
    expect(sessionGroupLine(undefined, undefined)).toBe('')
  })
})
