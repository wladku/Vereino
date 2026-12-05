import { describe, expect, it } from '@jest/globals'
import { DEFAULT_QUIET_HOURS, clockMinutes, isValidWindow, quietEndAfter } from '../quiet-hours'

const ZONE = 'Europe/Warsaw'

describe('quiet hours (REQ-WP06)', () => {
  it('parses HH:MM only', () => {
    expect(clockMinutes('07:30')).toBe(450)
    expect(clockMinutes('24:00')).toBeNull()
    expect(clockMinutes('7:30')).toBeNull()
  })

  it('refuses equal or malformed windows', () => {
    expect(isValidWindow('21:00', '07:00')).toBe(true)
    expect(isValidWindow('08:00', '08:00')).toBe(false)
    expect(isValidWindow('x', '08:00')).toBe(false)
    expect(isValidWindow('08:00', 'x')).toBe(false)
  })

  it('a window crossing midnight ends the next morning when entered in the evening', () => {
    // 21:30 Warsaw (winter, UTC+1) = 20:30Z.
    expect(quietEndAfter(new Date('2026-12-03T20:30:00Z'), ZONE, DEFAULT_QUIET_HOURS)?.toISOString()).toBe(
      '2026-12-04T06:00:00.000Z',
    )
  })

  it('ends the same morning when entered after midnight, and is null outside', () => {
    expect(quietEndAfter(new Date('2026-12-04T02:00:00Z'), ZONE, DEFAULT_QUIET_HOURS)?.toISOString()).toBe(
      '2026-12-04T06:00:00.000Z',
    )
    expect(quietEndAfter(new Date('2026-12-04T12:00:00Z'), ZONE, DEFAULT_QUIET_HOURS)).toBeNull()
  })

  it('handles a daytime window, DST, and quiet hours off', () => {
    const day = { enabled: true, start: '12:00', end: '14:00' }
    // Summer (UTC+2): 12:30 Warsaw = 10:30Z, ends 12:00Z.
    expect(quietEndAfter(new Date('2026-07-01T10:30:00Z'), ZONE, day)?.toISOString()).toBe('2026-07-01T12:00:00.000Z')
    expect(quietEndAfter(new Date('2026-07-01T13:00:00Z'), ZONE, day)).toBeNull()
    expect(quietEndAfter(new Date('2026-07-01T10:30:00Z'), ZONE, { ...day, enabled: false })).toBeNull()
    expect(quietEndAfter(new Date('2026-07-01T10:30:00Z'), ZONE, { ...day, end: '12:00' })).toBeNull()
  })
})
