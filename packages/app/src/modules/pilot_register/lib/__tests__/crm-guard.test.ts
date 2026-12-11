// The CRM tenant guard (operator CRM spec DD-CR04, REQ-CR03, unit part of TEST-CR01; #1444). The upgrade watch over the
// installed module's pages and routes reads files, so it lives in `../../__tests__/crm-installed-routes.test.ts`.
import { describe, expect, it } from '@jest/globals'
import { CRM_API_PREFIXES, crmAccessAllowed, crmGuardDecision, isCrmApiPath, isCrmPagePath } from '../crm-guard'

const OPERATOR_TENANT = '11111111-1111-4111-8111-111111111111'
const CLUB_TENANT = '33333333-3333-4333-8333-333333333333'
const ENV = {
  VEREINO_OPERATOR_TENANT_ID: OPERATOR_TENANT,
  VEREINO_OPERATOR_ORGANIZATION_ID: '22222222-2222-4222-8222-222222222222',
}

describe('CRM paths', () => {
  it('recognises the CRM API paths and nothing beside them', () => {
    expect(CRM_API_PREFIXES).toEqual(['/customers'])
    for (const pathname of [
      '/customers',
      '/customers/',
      '/customers/companies',
      '/Customers/People/1',
      '//customers//deals',
    ]) {
      expect(isCrmApiPath(pathname)).toBe(true)
    }
    for (const pathname of ['/', '/customer', '/customers-x', '/pilot_register/pilots', '/customer_accounts/me']) {
      expect(isCrmApiPath(pathname)).toBe(false)
    }
  })

  it('recognises the CRM pages, the task list, the calendar and the CRM settings', () => {
    for (const pathname of [
      '/backend/customers',
      '/backend/customers/companies-v2/abc',
      '/backend/customer-tasks',
      '/backend/calendar',
      '/backend/config/customers/pipeline-stages',
    ]) {
      expect(isCrmPagePath(pathname)).toBe(true)
    }
    for (const pathname of ['/backend', '/backend/config', '/backend/operator/pilots', '/backend/calendars']) {
      expect(isCrmPagePath(pathname)).toBe(false)
    }
  })
})

describe('crmAccessAllowed', () => {
  it('admits only the configured operator tenant, in any letter case', () => {
    expect(crmAccessAllowed(OPERATOR_TENANT, ENV)).toBe(true)
    expect(crmAccessAllowed(OPERATOR_TENANT.toUpperCase(), ENV)).toBe(true)
    expect(crmAccessAllowed(CLUB_TENANT, ENV)).toBe(false)
  })

  it('refuses everyone without a session tenant or without a valid operator scope (fail closed)', () => {
    expect(crmAccessAllowed(null, ENV)).toBe(false)
    expect(crmAccessAllowed(undefined, ENV)).toBe(false)
    expect(crmAccessAllowed(OPERATOR_TENANT, {})).toBe(false)
    expect(crmAccessAllowed(OPERATOR_TENANT, { VEREINO_OPERATOR_TENANT_ID: OPERATOR_TENANT })).toBe(false)
  })

  it('reads the process environment by default', () => {
    expect(typeof crmAccessAllowed(CLUB_TENANT)).toBe('boolean')
  })
})

describe('crmGuardDecision', () => {
  it('refuses a signed-in session of another tenant on a CRM path, API and page alike', () => {
    expect(
      crmGuardDecision({ kind: 'api', pathname: '/customers/companies', tenantId: CLUB_TENANT, signedIn: true }, ENV),
    ).toBe('refuse')
    expect(
      crmGuardDecision({ kind: 'page', pathname: '/backend/calendar', tenantId: CLUB_TENANT, signedIn: true }, ENV),
    ).toBe('refuse')
    expect(
      crmGuardDecision({ kind: 'api', pathname: '/customers/people', tenantId: OPERATOR_TENANT, signedIn: true }, {}),
    ).toBe('refuse')
  })

  it('passes the operator, any other path and a request without a session', () => {
    expect(
      crmGuardDecision(
        { kind: 'api', pathname: '/customers/companies', tenantId: OPERATOR_TENANT, signedIn: true },
        ENV,
      ),
    ).toBe('pass')
    expect(
      crmGuardDecision({ kind: 'api', pathname: '/people/persons', tenantId: CLUB_TENANT, signedIn: true }, ENV),
    ).toBe('pass')
    expect(
      crmGuardDecision({ kind: 'page', pathname: '/backend/customers', tenantId: CLUB_TENANT, signedIn: true }, ENV),
    ).toBe('refuse')
    expect(
      crmGuardDecision({ kind: 'page', pathname: '/backend/people', tenantId: CLUB_TENANT, signedIn: true }, ENV),
    ).toBe('pass')
    expect(
      crmGuardDecision({ kind: 'api', pathname: '/customers/companies', tenantId: null, signedIn: false }, ENV),
    ).toBe('pass')
    expect(typeof crmGuardDecision({ kind: 'api', pathname: '/customers', tenantId: null, signedIn: true })).toBe(
      'string',
    )
  })
})
