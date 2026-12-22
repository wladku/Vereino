// People life-cycle spec *Security → Rate limits* (#303): the re-send limits, the integration opt-in and the wait.
import { describe, expect, it } from '@jest/globals'
import {
  DEPARTURE_REQUESTS_PER_MEMBER,
  RESEND_PER_ACCOUNT,
  RESEND_PER_ACTOR,
  accountDeletionLimits,
  bulkInvitationLimits,
  departureRequestLimits,
  resendLimits,
  retryAfterMinutes,
  testLimiterRequested,
} from '../account-limits'

describe('resendLimits', () => {
  it('limits the account to 3 in 5 minutes and the administrator to 20 in an hour, keyed by tenant', () => {
    expect(resendLimits({ tenantId: 't', personId: 'p', actorUserId: 'u' })).toEqual([
      { config: { points: 3, duration: 300, keyPrefix: 'people_resend_invitation' }, key: 't:p' },
      { config: { points: 20, duration: 3600, keyPrefix: 'people_resend_invitation_actor' }, key: 't:u' },
    ])
    expect(RESEND_PER_ACCOUNT.points).toBe(3)
    expect(RESEND_PER_ACTOR.points).toBe(20)
  })
})

describe('departureRequestLimits (#306)', () => {
  it('limits a member to 5 departure requests in 24 hours, keyed by tenant and person', () => {
    expect(departureRequestLimits({ tenantId: 't', callerPersonId: 'p' })).toEqual([
      { config: { points: 5, duration: 86400, keyPrefix: 'people_departure_request' }, key: 't:p' },
    ])
    expect(DEPARTURE_REQUESTS_PER_MEMBER.points).toBe(5)
  })
})

describe('accountDeletionLimits (#1192)', () => {
  it('limits a member to 3 account deletion attempts in an hour, keyed by tenant and person', () => {
    expect(accountDeletionLimits({ tenantId: 't', callerPersonId: 'p' })).toEqual([
      { config: { points: 3, duration: 3600, keyPrefix: 'people_account_self_delete' }, key: 't:p' },
    ])
  })
})

describe('bulkInvitationLimits (#1846)', () => {
  it('takes one point per id of a send on the club key, 600 in an hour', () => {
    const limits = bulkInvitationLimits({ tenantId: 't', organizationId: 'o', count: 2 })
    expect(limits).toEqual([
      { config: { points: 600, duration: 3600, keyPrefix: 'people_bulk_invitation' }, key: 't:o' },
      { config: { points: 600, duration: 3600, keyPrefix: 'people_bulk_invitation' }, key: 't:o' },
    ])
    expect(bulkInvitationLimits({ tenantId: 't', organizationId: 'o', count: -1 })).toEqual([])
  })
})

describe('testLimiterRequested', () => {
  const env = { OM_TEST_MODE: '1', OM_TEST_AUTH_RATE_LIMIT_MODE: 'opt-in' }

  it('is true only for the platform opt-in with the header on', () => {
    expect(testLimiterRequested(env, 'on')).toBe(true)
    expect(testLimiterRequested(env, 'off')).toBe(false)
    expect(testLimiterRequested(env, null)).toBe(false)
    expect(testLimiterRequested({ ...env, OM_TEST_MODE: undefined }, 'on')).toBe(false)
    expect(testLimiterRequested({ ...env, OM_TEST_AUTH_RATE_LIMIT_MODE: 'always' }, 'on')).toBe(false)
  })
})

describe('retryAfterMinutes', () => {
  it('rounds the seconds up to whole minutes, at least one', () => {
    expect(retryAfterMinutes(1)).toBe(1)
    expect(retryAfterMinutes(60)).toBe(1)
    expect(retryAfterMinutes(61)).toBe(2)
    expect(retryAfterMinutes(300)).toBe(5)
    expect(retryAfterMinutes(0)).toBe(1)
    expect(retryAfterMinutes(Number.NaN)).toBe(1)
  })
})
