import { describe, expect, it } from '@jest/globals'
import { accessStateSetSchema } from '../validators'

const STATE = {
  status: 'no_decision',
  termEndsOn: '2027-04-30',
  firstPaidMonth: '2027-05-01',
  priceGuaranteedUntil: '2028-04-30',
  contactEmail: 'contact@example.org',
  restriction: { stage: 'grace', startedOn: '2027-05-02', readOnlyFrom: '2027-05-16', deletionDate: '2027-08-14' },
}

describe('club_core.access_state.set input (club access state spec, #1529)', () => {
  it('accepts a state, a cleared state and the notify flag', () => {
    expect(accessStateSetSchema.safeParse({ source: 'pilot_register', state: STATE }).success).toBe(true)
    expect(accessStateSetSchema.safeParse({ source: 'pilot_register', state: null, notify: false }).success).toBe(true)
  })

  it('refuses a partial restriction, an unknown status, a bad date or a foreign scope', () => {
    const partial = { stage: 'grace', startedOn: '2027-05-02', readOnlyFrom: '2027-05-16' }
    for (const state of [
      { ...STATE, restriction: partial },
      { ...STATE, status: 'pilot' },
      { ...STATE, termEndsOn: '30.04.2027' },
      { ...STATE, tenantId: '11111111-1111-4111-8111-111111111111' },
    ]) {
      expect(accessStateSetSchema.safeParse({ source: 'pilot_register', state }).success).toBe(false)
    }
    expect(accessStateSetSchema.safeParse({ source: 'Pilot Register', state: null }).success).toBe(false)
  })
})

describe('the cause of a restriction (#1953)', () => {
  it('accepts both causes and a missing one, which stays absent', () => {
    for (const cause of ['pilot_ended', 'payment_overdue']) {
      const parsed = accessStateSetSchema.parse({
        source: 'pilot_register',
        state: { ...STATE, restriction: { ...STATE.restriction, cause } },
      })
      expect(parsed.state?.restriction?.cause).toBe(cause)
    }
    const parsed = accessStateSetSchema.parse({ source: 'pilot_register', state: STATE })
    expect(parsed.state?.restriction).not.toHaveProperty('cause')
  })

  it('refuses an unknown cause', () => {
    const restriction = { ...STATE.restriction, cause: 'unpaid' }
    expect(accessStateSetSchema.safeParse({ source: 'pilot_register', state: { ...STATE, restriction } }).success).toBe(
      false,
    )
  })
})
