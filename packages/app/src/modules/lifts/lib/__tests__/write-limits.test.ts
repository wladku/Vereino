import { describe, expect, it } from '@jest/globals'
import { LIFTS_WRITES_PER_USER, liftsWriteLimit, retryAfterFromHeader } from '../write-limits'

describe('liftsWriteLimit', () => {
  it('counts 30 writes a minute per tenant and user', () => {
    expect(liftsWriteLimit({ tenantId: 't-1', userId: 'u-1' })).toEqual({
      config: { points: 30, duration: 60, keyPrefix: 'lifts_write_user' },
      key: 't-1:u-1',
    })
  })

  it('gives each user an own key and a fresh config copy', () => {
    const first = liftsWriteLimit({ tenantId: 't-1', userId: 'u-1' })
    const second = liftsWriteLimit({ tenantId: 't-1', userId: 'u-2' })
    expect(first.key).not.toBe(second.key)
    expect(first.config).not.toBe(LIFTS_WRITES_PER_USER)
  })
})

describe('retryAfterFromHeader', () => {
  it('reads whole seconds and rounds a fraction up', () => {
    expect(retryAfterFromHeader('42')).toBe(42)
    expect(retryAfterFromHeader('2.5')).toBe(3)
  })

  it('answers 1 for a missing, unreadable or too small value', () => {
    expect(retryAfterFromHeader(null)).toBe(1)
    expect(retryAfterFromHeader('soon')).toBe(1)
    expect(retryAfterFromHeader('0')).toBe(1)
  })
})
