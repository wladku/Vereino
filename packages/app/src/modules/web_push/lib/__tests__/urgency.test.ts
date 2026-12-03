import { describe, expect, it } from '@jest/globals'
import { isUrgentSessionChange } from '../urgency'

const now = new Date('2026-12-03T15:00:00Z')

describe('urgency (REQ-WP06)', () => {
  it('a session change starting within 12 hours is urgent', () => {
    expect(isUrgentSessionChange(true, new Date('2026-12-03T17:00:00Z'), now)).toBe(true)
    expect(isUrgentSessionChange(true, new Date('2026-12-04T03:00:00Z'), now)).toBe(true)
    expect(isUrgentSessionChange(true, new Date('2026-12-04T03:00:01Z'), now)).toBe(false)
    expect(isUrgentSessionChange(true, new Date('2026-12-03T14:30:00Z'), now)).toBe(true)
    expect(isUrgentSessionChange(true, new Date('2026-12-03T13:00:00Z'), now)).toBe(false)
  })

  it('anything else is not urgent', () => {
    expect(isUrgentSessionChange(false, new Date('2026-12-03T17:00:00Z'), now)).toBe(false)
    expect(isUrgentSessionChange(true, null, now)).toBe(false)
    expect(isUrgentSessionChange(true, new Date('nope'), now)).toBe(false)
  })
})
