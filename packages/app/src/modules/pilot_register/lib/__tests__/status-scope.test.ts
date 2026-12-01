import { describe, expect, it } from '@jest/globals'
import { configuredOperatorIds, isProductionInstance, readOperatorScope, registerMayAct } from '../operator-scope'
import { actionAllowed, correctionNeedsStart, isPilotStatus, statusAfter, statusOnStart } from '../status'

const TENANT = '11111111-1111-4111-8111-111111111111'
const ORG = '22222222-2222-4222-8222-222222222222'

describe('status rules', () => {
  it('knows the statuses', () => {
    expect(isPilotStatus('deciding')).toBe(true)
    expect(isPilotStatus('lapsed')).toBe(false)
    expect(isPilotStatus(3)).toBe(false)
  })

  it('refuses the invalid transitions', () => {
    expect(actionAllowed('mark_paid', 'awaiting_activation')).toBe(false)
    expect(actionAllowed('mark_paid', 'ended')).toBe(false)
    expect(actionAllowed('mark_paid', 'deciding')).toBe(true)
    expect(actionAllowed('extend', 'paid')).toBe(false)
    expect(actionAllowed('extend', 'no_decision')).toBe(true)
    expect(actionAllowed('end', 'ended')).toBe(false)
    expect(actionAllowed('end', 'paid')).toBe(true)
  })

  it('names the status after an action', () => {
    expect(statusAfter('mark_paid')).toBe('paid')
    expect(statusAfter('end')).toBe('ended')
    expect(statusAfter('extend')).toBe('pilot')
  })

  it('starts a pilot only from awaiting activation', () => {
    expect(statusOnStart('awaiting_activation')).toBe('pilot')
    expect(statusOnStart('paid')).toBe('paid')
    expect(correctionNeedsStart('deciding')).toBe(true)
    expect(correctionNeedsStart('ended')).toBe(false)
  })
})

describe('operator scope', () => {
  it('reads both ids or nothing', () => {
    expect(readOperatorScope({ VEREINO_OPERATOR_TENANT_ID: TENANT, VEREINO_OPERATOR_ORGANIZATION_ID: ORG })).toEqual({
      tenantId: TENANT,
      organizationId: ORG,
    })
    expect(
      readOperatorScope({
        VEREINO_OPERATOR_TENANT_ID: TENANT.toUpperCase(),
        VEREINO_OPERATOR_ORGANIZATION_ID: ` ${ORG} `,
      }),
    ).toEqual({ tenantId: TENANT, organizationId: ORG })
    expect(readOperatorScope({ VEREINO_OPERATOR_TENANT_ID: TENANT })).toBeNull()
    expect(readOperatorScope({ VEREINO_OPERATOR_TENANT_ID: 'x', VEREINO_OPERATOR_ORGANIZATION_ID: ORG })).toBeNull()
  })

  it('reports the configured ids one by one', () => {
    expect(configuredOperatorIds({ VEREINO_OPERATOR_ORGANIZATION_ID: ORG })).toEqual({
      tenantId: null,
      organizationId: ORG,
    })
  })

  it('acts on production or with the runner switch only', () => {
    expect(isProductionInstance({ VEREINO_ENVIRONMENT: 'production' })).toBe(true)
    expect(isProductionInstance({ VEREINO_ENVIRONMENT: 'staging' })).toBe(false)
    expect(isProductionInstance({})).toBe(false)
    expect(registerMayAct({ VEREINO_ENVIRONMENT: ' production ' })).toBe(true)
    expect(registerMayAct({ VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: '1' })).toBe(true)
    expect(registerMayAct({ VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: 'no' })).toBe(false)
    expect(registerMayAct({ VEREINO_ENVIRONMENT: 'staging' })).toBe(false)
  })
})
