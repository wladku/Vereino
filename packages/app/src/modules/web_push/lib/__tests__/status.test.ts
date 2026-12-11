import { describe, expect, it } from '@jest/globals'
import { DELIVERY_STATUSES } from '../delivery-rules'
import { STATUS_DELIVERY_DAYS, STATUS_USAGE, deliveryCounts, statusScope, statusWindows } from '../status'

const TENANT = '11111111-1111-4111-8111-111111111111'
const ORG = '22222222-2222-4222-8222-222222222222'

describe('statusScope', () => {
  it('takes the club from --tenant and --org in any order', () => {
    expect(statusScope(['--tenant', TENANT, '--org', ORG])).toEqual({ tenantId: TENANT, organizationId: ORG })
    expect(statusScope(['--org', ORG, '--tenant', TENANT])).toEqual({ tenantId: TENANT, organizationId: ORG })
  })

  it('refuses a missing option, a missing value or a value that is no id', () => {
    expect(statusScope([])).toBeNull()
    expect(statusScope(['--tenant', TENANT])).toBeNull()
    expect(statusScope(['--org', ORG])).toBeNull()
    expect(statusScope(['--tenant', '--org', ORG])).toBeNull()
    expect(statusScope(['--tenant', TENANT, '--org'])).toBeNull()
    expect(statusScope(['--tenant', 'acme', '--org', ORG])).toBeNull()
  })

  it('refuses anything else on the line', () => {
    expect(statusScope(['--tenant', TENANT, '--org', ORG, '--all'])).toBeNull()
  })

  it('names both options in its usage line', () => {
    expect(STATUS_USAGE).toContain('--tenant')
    expect(STATUS_USAGE).toContain('--org')
  })
})

describe('statusWindows', () => {
  it('splits subscriptions at 60 days and deliveries at 7 days before now', () => {
    const now = new Date('2026-12-09T12:00:00Z')
    expect(STATUS_DELIVERY_DAYS).toBe(7)
    expect(statusWindows(now)).toEqual({
      unconfirmedBefore: new Date('2026-10-10T12:00:00Z'),
      deliveriesSince: new Date('2026-12-02T12:00:00Z'),
    })
  })
})

describe('deliveryCounts', () => {
  it('lists every state with 0 when there are no rows', () => {
    const counts = deliveryCounts([])
    expect(Object.keys(counts)).toEqual([...DELIVERY_STATUSES])
    expect(Object.values(counts).every((value) => value === 0)).toBe(true)
  })

  it('takes counts given as text and ignores an unknown state', () => {
    expect(
      deliveryCounts([
        { status: 'sent', count: '3' },
        { status: 'failed', count: 1 },
        { status: 'skipped_read', count: '2' },
        { status: 'bogus', count: '9' },
      ]),
    ).toEqual({
      queued: 0,
      sent: 3,
      gone: 0,
      failed: 1,
      skipped_read: 2,
      skipped_stale: 0,
      skipped_category: 0,
      collapsed: 0,
    })
  })
})
