import { describe, expect, it } from '@jest/globals'
import { CLUB_PAYMENTS_CHARGE_SPOT, chargeSpotContext } from '../charge-spot'

describe('charge spot (#2122)', () => {
  it('has the documented spot id', () => {
    expect(CLUB_PAYMENTS_CHARGE_SPOT).toBe('vereino:club:payments:charge')
  })

  it('copies only the charge id and the group id', () => {
    const charge = {
      id: 'charge-1',
      groupId: 'group-1',
      description: 'Fee',
      person: { firstName: 'Ola', lastName: 'Nowak' },
      amountDue: 12000,
      remaining: 12000,
    }
    expect(chargeSpotContext(charge)).toEqual({ chargeId: 'charge-1', groupId: 'group-1' })
  })

  it('gives null for a charge without a group', () => {
    expect(chargeSpotContext({ id: 'charge-2', groupId: null })).toEqual({ chargeId: 'charge-2', groupId: null })
    expect(chargeSpotContext({ id: 'charge-3' })).toEqual({ chargeId: 'charge-3', groupId: null })
  })
})
