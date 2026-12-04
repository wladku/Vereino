import { describe, expect, it } from '@jest/globals'
import { CAP_WINDOW_MS, COLLAPSED_TAG, PERSON_HOURLY_CAP, capDecision, capWindowStart } from '../cap'

describe('per-person cap (REQ-WP09, Q-WP06; #1124)', () => {
  const base = { urgent: false, category: 'messages', sentInWindow: 0, noticeInWindow: false }

  it('sends the first six non-urgent pushes of an hour', () => {
    expect(PERSON_HOURLY_CAP).toBe(6)
    expect(capDecision({ ...base, sentInWindow: 5 })).toBe('send')
  })

  it('turns the seventh into the collapsed notice and collapses every further one', () => {
    expect(capDecision({ ...base, sentInWindow: 6 })).toBe('collapse_notice')
    expect(capDecision({ ...base, sentInWindow: 9, noticeInWindow: true })).toBe('collapsed')
  })

  it('never caps an urgent push or the test push', () => {
    expect(capDecision({ ...base, urgent: true, sentInWindow: 50, noticeInWindow: true })).toBe('send')
    expect(capDecision({ ...base, category: 'test', sentInWindow: 50, noticeInWindow: true })).toBe('send')
  })

  it('counts a rolling hour and tags the notice with a valid Topic', () => {
    const now = new Date('2026-12-03T18:00:00Z')
    expect(now.getTime() - capWindowStart(now).getTime()).toBe(CAP_WINDOW_MS)
    expect(COLLAPSED_TAG).toMatch(/^[A-Za-z0-9_-]{1,32}$/)
  })
})
