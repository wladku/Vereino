import { describe, expect, it } from '@jest/globals'
import {
  MERGE_LOCK_MS,
  MERGE_MAX_ATTEMPTS,
  MERGE_REQUEST_TTL_MS,
  mergeAttempt,
  mergeRequestLocked,
  mergeRequestStanding,
  versionMatches,
  versionOf,
  type MergeRequestView,
} from '../rules'

const NOW = new Date('2026-12-04T12:00:00.000Z')
const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs)
const request = (over: Partial<MergeRequestView> = {}): MergeRequestView => ({
  state: 'open',
  attempts: 0,
  expiresAt: at(MERGE_REQUEST_TTL_MS),
  endedAt: null,
  ...over,
})

describe('merge request lifetime (J-GA05)', () => {
  it('lives 15 minutes, five attempts, a 15-minute lock', () => {
    expect(MERGE_REQUEST_TTL_MS).toBe(15 * 60_000)
    expect(MERGE_MAX_ATTEMPTS).toBe(5)
    expect(MERGE_LOCK_MS).toBe(15 * 60_000)
  })

  it('is locked only when closed by the fifth wrong attempt', () => {
    expect(mergeRequestLocked(request({ state: 'closed', attempts: 5 }))).toBe(true)
    expect(mergeRequestLocked(request({ state: 'closed', attempts: 2 }))).toBe(false)
    expect(mergeRequestLocked(request({ state: 'open', attempts: 5 }))).toBe(false)
  })

  it('stands open, expired, locked or ended', () => {
    expect(mergeRequestStanding(request(), NOW)).toBe('open')
    expect(mergeRequestStanding(request({ expiresAt: NOW }), NOW)).toBe('expired')
    expect(mergeRequestStanding(request({ state: 'done', endedAt: NOW }), NOW)).toBe('ended')
    expect(mergeRequestStanding(request({ state: 'closed', attempts: 1, endedAt: NOW }), NOW)).toBe('ended')
    expect(mergeRequestStanding(request({ state: 'closed', attempts: 5, endedAt: at(-60_000) }), NOW)).toBe('locked')
    expect(mergeRequestStanding(request({ state: 'closed', attempts: 5, endedAt: at(-MERGE_LOCK_MS) }), NOW)).toBe(
      'ended',
    )
    // A locked request without an end time falls back to its expiry.
    expect(mergeRequestStanding(request({ state: 'closed', attempts: 5, expiresAt: at(60_000) }), NOW)).toBe('locked')
  })
})

describe('mergeAttempt', () => {
  it('merges only when both codes are right', () => {
    expect(mergeAttempt({ receivingOk: true, joiningOk: true, attempts: 4 })).toEqual({ outcome: 'merge' })
  })

  it('counts a wrong attempt and locks at the fifth', () => {
    expect(mergeAttempt({ receivingOk: true, joiningOk: false, attempts: 0 })).toEqual({
      outcome: 'wrong',
      attempts: 1,
      remaining: 4,
      locked: false,
    })
    expect(mergeAttempt({ receivingOk: false, joiningOk: true, attempts: 4 })).toEqual({
      outcome: 'wrong',
      attempts: 5,
      remaining: 0,
      locked: true,
    })
    expect(mergeAttempt({ receivingOk: false, joiningOk: false, attempts: 7 })).toMatchObject({
      remaining: 0,
      locked: true,
    })
  })
})

describe('versionOf / versionMatches', () => {
  it('reads an ISO date and compares to the millisecond', () => {
    expect(versionOf(undefined)).toBeNull()
    expect(versionOf('  ')).toBeNull()
    expect(versionOf('not a date')).toBeNull()
    expect(versionOf(NOW.toISOString())?.getTime()).toBe(NOW.getTime())
    expect(versionMatches(NOW, new Date(NOW.getTime()))).toBe(true)
    expect(versionMatches(NOW, at(1))).toBe(false)
  })
})
