// #1384 (unit part of TEST-M02, the reset half): which club a password reset request is for and which accounts get an
// e-mail when one address holds accounts in several clubs.
import { describe, expect, it } from '@jest/globals'
import {
  LOGIN_TENANT_COOKIE,
  clubResetRedirect,
  SETUP_TOKEN_MAX_LENGTH,
  cookieValue,
  passwordSetupTenant,
  resetTargets,
  resetTenantHint,
  setupTokenShape,
  tenantHintValue,
} from '../password-reset'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'

describe('tenantHintValue', () => {
  it('accepts a UUID, trimmed and lower-cased', () => {
    expect(tenantHintValue(` ${A.toUpperCase()} `)).toBe(A)
  })

  it('treats anything else as no hint', () => {
    expect(tenantHintValue(undefined)).toBeNull()
    expect(tenantHintValue(null)).toBeNull()
    expect(tenantHintValue(42)).toBeNull()
    expect(tenantHintValue('')).toBeNull()
    expect(tenantHintValue('ks-avocado')).toBeNull()
    expect(tenantHintValue(`${A}' OR 1=1`)).toBeNull()
  })
})

describe('resetTenantHint', () => {
  it('prefers the host club, then the form, then the remembered tenant', () => {
    expect(resetTenantHint({ host: A, form: B, cookie: C })).toBe(A)
    expect(resetTenantHint({ host: null, form: B, cookie: C })).toBe(B)
    expect(resetTenantHint({ form: 'nope', cookie: C })).toBe(C)
  })

  it('is null when no source names a tenant', () => {
    expect(resetTenantHint({})).toBeNull()
    expect(resetTenantHint({ host: '', form: 'x', cookie: undefined })).toBeNull()
  })
})

describe('cookieValue', () => {
  it('reads one cookie of a Cookie header, decoded', () => {
    expect(cookieValue(`theme=dark; ${LOGIN_TENANT_COOKIE}=${encodeURIComponent(A)}; x=a=b`, LOGIN_TENANT_COOKIE)).toBe(
      A,
    )
    expect(cookieValue('x=a=b', 'x')).toBe('a=b')
  })

  it('is undefined for a missing header, a missing cookie or a malformed value', () => {
    expect(cookieValue(null, LOGIN_TENANT_COOKIE)).toBeUndefined()
    expect(cookieValue(undefined, LOGIN_TENANT_COOKIE)).toBeUndefined()
    expect(cookieValue('theme=dark', LOGIN_TENANT_COOKIE)).toBeUndefined()
    expect(cookieValue(`${LOGIN_TENANT_COOKIE}=%E0%A4%A`, LOGIN_TENANT_COOKIE)).toBeUndefined()
  })
})

describe('resetTargets', () => {
  const inA = { id: 'a', tenantId: A }
  const inB = { id: 'b', tenantId: B }
  const tenantless = { id: 'n', tenantId: null }
  const noTenantKey: { id: string; tenantId?: string | null } = { id: 'k' }

  it('resets only the hinted club account when it exists', () => {
    expect(resetTargets(inB, [inA, inB])).toEqual([inB])
  })

  it('otherwise resets every account of the address, one each, ordered by tenant', () => {
    expect(resetTargets(null, [inB, inA])).toEqual([inA, inB])
    expect(resetTargets(null, [inA, tenantless, noTenantKey])).toEqual([tenantless, noTenantKey, inA])
    expect(resetTargets(null, [])).toEqual([])
  })
})

describe('clubResetRedirect', () => {
  it('moves the page to APP_URL with the host club tenant', () => {
    expect(clubResetRedirect({ appUrl: 'https://app.example.org/', hostTenantId: A })).toBe(
      `https://app.example.org/reset?tenant=${A}`,
    )
  })

  it('moves it without a tenant when the host names no club', () => {
    expect(clubResetRedirect({ appUrl: ' https://app.example.org ', hostTenantId: null })).toBe(
      'https://app.example.org/reset',
    )
  })

  it('is null without APP_URL', () => {
    expect(clubResetRedirect({ appUrl: undefined, hostTenantId: A })).toBeNull()
    expect(clubResetRedirect({ appUrl: '  ', hostTenantId: A })).toBeNull()
  })
})

describe('setupTokenShape (#1947)', () => {
  it('accepts a token of 10 up to the maximum characters', () => {
    expect(setupTokenShape('a'.repeat(10))).toBe(true)
    expect(setupTokenShape('a'.repeat(SETUP_TOKEN_MAX_LENGTH))).toBe(true)
  })

  it('refuses a short, an overlong and a non-string token', () => {
    expect(setupTokenShape('a'.repeat(9))).toBe(false)
    expect(setupTokenShape('a'.repeat(SETUP_TOKEN_MAX_LENGTH + 1))).toBe(false)
    expect(setupTokenShape(undefined)).toBe(false)
  })
})

describe('passwordSetupTenant (#1947)', () => {
  it('takes the hint outside a club address', () => {
    expect(passwordSetupTenant({ onClubHost: false, hostTenantId: null, hint: A })).toBe(A)
    expect(passwordSetupTenant({ onClubHost: false, hostTenantId: null, hint: 'nope' })).toBeNull()
    expect(passwordSetupTenant({ onClubHost: false, hostTenantId: null, hint: undefined })).toBeNull()
  })

  it("takes the host club's tenant on a club address, with no hint or the same one", () => {
    expect(passwordSetupTenant({ onClubHost: true, hostTenantId: A, hint: undefined })).toBe(A)
    expect(passwordSetupTenant({ onClubHost: true, hostTenantId: A, hint: A.toUpperCase() })).toBe(A)
  })

  it('names no tenant on a club address that names no club or whose hint differs', () => {
    expect(passwordSetupTenant({ onClubHost: true, hostTenantId: null, hint: A })).toBeNull()
    expect(passwordSetupTenant({ onClubHost: true, hostTenantId: A, hint: B })).toBeNull()
  })
})
