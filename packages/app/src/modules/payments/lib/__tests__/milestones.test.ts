import { describe, expect, it } from '@jest/globals'
import { paymentsMilestones } from '../milestones'

// `first_payment` (#1950): the earliest positive payment that is not a reversing entry; a second club's rows never count.
const A = { tenantId: 't-a', organizationId: 'o-a' }
const B = { tenantId: 't-b', organizationId: 'o-b' }

describe('paymentsMilestones', () => {
  it('takes the earliest credit of the club', () => {
    const rows = [
      { ...B, createdAt: new Date('2026-06-01T00:00:00Z'), amount: 5000, reversesPaymentId: null },
      { ...A, createdAt: new Date('2026-06-02T00:00:00Z'), amount: -5000, reversesPaymentId: 'p-1' },
      { ...A, createdAt: new Date('2026-06-02T00:00:00Z'), amount: 0, reversesPaymentId: null },
      { ...A, createdAt: new Date('2026-06-04T00:00:00Z'), amount: 5000, reversesPaymentId: null },
      { ...A, createdAt: new Date('2026-06-03T00:00:00Z'), amount: 1200, reversesPaymentId: null },
    ]
    expect(paymentsMilestones(rows, A, ['first_payment'])).toEqual({
      first_payment: { at: '2026-06-03T00:00:00.000Z', precision: 'exact' },
    })
  })

  it('leaves first_payment out when only another club was paid', () => {
    const rows = [{ ...B, createdAt: new Date('2026-06-01T00:00:00Z'), amount: 5000, reversesPaymentId: null }]
    expect(paymentsMilestones(rows, A, ['first_payment'])).toEqual({})
  })
})
