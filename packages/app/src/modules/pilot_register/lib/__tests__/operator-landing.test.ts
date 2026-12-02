import { describe, expect, it } from '@jest/globals'
import { PILOTS_HREF, isOperatorSession, operatorLandingApplies } from '../operator-landing'

const OPERATOR = {
  tenantId: '11111111-1111-4111-8111-111111111111',
  organizationId: '22222222-2222-4222-8222-222222222222',
}
const CLUB = {
  tenantId: '33333333-3333-4333-8333-333333333333',
  organizationId: '44444444-4444-4444-8444-444444444444',
}

describe('operator landing (#999)', () => {
  it('points at the register list', () => {
    expect(PILOTS_HREF).toBe('/backend/operator/pilots')
  })

  it('recognises only a session of the configured operator tenant and organization', () => {
    expect(isOperatorSession({ session: OPERATOR, operator: OPERATOR })).toBe(true)
    expect(isOperatorSession({ session: CLUB, operator: OPERATOR })).toBe(false)
    expect(
      isOperatorSession({ session: { ...OPERATOR, organizationId: CLUB.organizationId }, operator: OPERATOR }),
    ).toBe(false)
    expect(isOperatorSession({ session: { ...CLUB, tenantId: OPERATOR.tenantId }, operator: OPERATOR })).toBe(false)
    expect(isOperatorSession({ session: null, operator: OPERATOR })).toBe(false)
    expect(isOperatorSession({ session: OPERATOR, operator: null })).toBe(false)
  })

  it('replaces only the platform default answer of an operator session', () => {
    expect(operatorLandingApplies({ redirect: '/backend', session: OPERATOR, operator: OPERATOR })).toBe(true)
    expect(
      operatorLandingApplies({ redirect: '/backend/operator/pilots/1', session: OPERATOR, operator: OPERATOR }),
    ).toBe(false)
    expect(operatorLandingApplies({ redirect: undefined, session: OPERATOR, operator: OPERATOR })).toBe(false)
    expect(operatorLandingApplies({ redirect: '/backend', session: CLUB, operator: OPERATOR })).toBe(false)
    expect(operatorLandingApplies({ redirect: '/backend', session: OPERATOR, operator: null })).toBe(false)
  })
})
