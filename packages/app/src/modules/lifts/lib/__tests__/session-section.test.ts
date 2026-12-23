import { describe, expect, it } from '@jest/globals'
import { sessionLiftsTarget } from '../session-section'

const occurrence = { id: 'occ-1' }

describe('sessionLiftsTarget', () => {
  it('reads for a member read that found the session while lifts are on', () => {
    expect(sessionLiftsTarget({ occurrence, liftsEnabled: true, memberSession: true, staffAs: null })).toBe('occ-1')
  })

  it('reads for the coach of the session', () => {
    expect(sessionLiftsTarget({ occurrence, liftsEnabled: true, memberSession: false, staffAs: 'coach' })).toBe('occ-1')
  })

  it('makes no call for a coordinator without a member read (#1908)', () => {
    expect(sessionLiftsTarget({ occurrence, liftsEnabled: true, memberSession: false, staffAs: 'coordinator' })).toBe(
      null,
    )
    expect(sessionLiftsTarget({ occurrence, liftsEnabled: true, staffAs: 'coordinator' })).toBe(null)
  })

  it('reads for a coordinator whose member read found the session', () => {
    expect(sessionLiftsTarget({ occurrence, liftsEnabled: true, memberSession: true, staffAs: 'coordinator' })).toBe(
      'occ-1',
    )
  })

  it('makes no call while lifts are off', () => {
    expect(sessionLiftsTarget({ occurrence, liftsEnabled: false, memberSession: true, staffAs: 'coach' })).toBe(null)
    expect(sessionLiftsTarget({ occurrence, memberSession: true })).toBe(null)
  })

  it('makes no call on a cancelled session (#1909)', () => {
    const cancelled = { id: 'occ-1', status: 'cancelled' }
    expect(sessionLiftsTarget({ occurrence: cancelled, liftsEnabled: true, memberSession: true })).toBe(null)
    expect(sessionLiftsTarget({ occurrence: cancelled, liftsEnabled: true, staffAs: 'coach' })).toBe(null)
    expect(
      sessionLiftsTarget({ occurrence: { id: 'occ-1', status: 'scheduled' }, liftsEnabled: true, memberSession: true }),
    ).toBe('occ-1')
  })

  it('makes no call without a session', () => {
    expect(sessionLiftsTarget({ liftsEnabled: true, memberSession: true })).toBe(null)
    expect(sessionLiftsTarget({ occurrence: null, liftsEnabled: true, memberSession: true })).toBe(null)
    expect(sessionLiftsTarget({ occurrence: { id: '' }, liftsEnabled: true, memberSession: true })).toBe(null)
    expect(sessionLiftsTarget(null)).toBe(null)
    expect(sessionLiftsTarget(undefined)).toBe(null)
  })
})
