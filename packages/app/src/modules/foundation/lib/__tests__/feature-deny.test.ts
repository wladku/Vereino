// The feature deny list (operator CRM spec DD-CR03, REQ-CR02, unit part of TEST-CR01; #1444).
import { describe, expect, it } from '@jest/globals'
import {
  DENIED_FEATURE_PATTERNS,
  DENY_ALLOWED_TENANT_ENV,
  denyAllowedTenantId,
  denyAppliesToTenant,
  isDeniedFeature,
  parseAclDenyArgs,
  withoutDeniedFeatures,
} from '../feature-deny'

const OPERATOR = '11111111-1111-4111-8111-111111111111'
const CLUB = '33333333-3333-4333-8333-333333333333'

describe('isDeniedFeature', () => {
  it('denies every CRM and feature-toggle feature, and their wildcard entries', () => {
    expect(DENIED_FEATURE_PATTERNS).toEqual(['customers.*', 'feature_toggles.*'])
    for (const feature of [
      'customers.*',
      'customers.companies.view',
      'customers.email.compose',
      'customers.some_future.feature',
      'feature_toggles.view',
      'feature_toggles.global.manage',
    ]) {
      expect(isDeniedFeature(feature)).toBe(true)
    }
  })

  it('keeps every other feature, including look-alike module ids', () => {
    for (const feature of [
      '*',
      'auth.users.list',
      'customer_accounts.view',
      'customers',
      'dashboards.view',
      'people.*',
    ]) {
      expect(isDeniedFeature(feature)).toBe(false)
    }
  })

  it('treats a pattern without a wildcard as one exact id', () => {
    expect(isDeniedFeature('x.view', ['x.view'])).toBe(true)
    expect(isDeniedFeature('x.view.more', ['x.view'])).toBe(false)
  })
})

describe('the allowed tenant', () => {
  it('reads the operator tenant id from the environment, trimmed and in lower case', () => {
    expect(DENY_ALLOWED_TENANT_ENV).toBe('VEREINO_OPERATOR_TENANT_ID')
    expect(denyAllowedTenantId({ VEREINO_OPERATOR_TENANT_ID: ` ${OPERATOR.toUpperCase()} ` })).toBe(OPERATOR)
  })

  it('is none when unset, empty or not a UUID', () => {
    expect(denyAllowedTenantId({})).toBeNull()
    expect(denyAllowedTenantId({ VEREINO_OPERATOR_TENANT_ID: ' ' })).toBeNull()
    expect(denyAllowedTenantId({ VEREINO_OPERATOR_TENANT_ID: 'operator' })).toBeNull()
  })

  it('applies the deny list to every tenant but the allowed one, and to all of them without one', () => {
    expect(denyAppliesToTenant(CLUB, OPERATOR)).toBe(true)
    expect(denyAppliesToTenant(null, OPERATOR)).toBe(true)
    expect(denyAppliesToTenant(OPERATOR, OPERATOR)).toBe(false)
    expect(denyAppliesToTenant(OPERATOR, null)).toBe(true)
  })
})

describe('withoutDeniedFeatures', () => {
  it('removes the denied features and keeps the rest in order, non-strings included', () => {
    expect(
      withoutDeniedFeatures(['auth.*', 'customers.*', 7, 'people.view', 'feature_toggles.view', 'auth.users.list']),
    ).toEqual({
      kept: ['auth.*', 7, 'people.view', 'auth.users.list'],
      removed: ['customers.*', 'feature_toggles.view'],
    })
  })

  it('finds nothing to strip in an empty, missing or malformed list', () => {
    expect(withoutDeniedFeatures([])).toEqual({ kept: [], removed: [] })
    expect(withoutDeniedFeatures(null)).toEqual({ kept: [], removed: [] })
    expect(withoutDeniedFeatures('customers.*')).toEqual({ kept: [], removed: [] })
  })

  it('takes other patterns', () => {
    expect(withoutDeniedFeatures(['a.b', 'c.d'], ['a.*'])).toEqual({ kept: ['c.d'], removed: ['a.b'] })
  })
})

describe('parseAclDenyArgs', () => {
  it('accepts only `status`', () => {
    expect(parseAclDenyArgs(['status'])).toEqual({ action: 'status' })
    expect(parseAclDenyArgs([])).toEqual({ error: 'missing action' })
    expect(parseAclDenyArgs(['strip'])).toEqual({ error: 'unknown action strip' })
    expect(parseAclDenyArgs(['status', '--all'])).toEqual({ error: 'unknown argument --all' })
  })
})
