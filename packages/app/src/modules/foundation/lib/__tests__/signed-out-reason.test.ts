// #1152: why a browser was signed out — the token claims, the role-change rule and the `/login` address.
import { describe, expect, it } from '@jest/globals'
import {
  SIGNED_OUT_PARAM,
  isLoginLocation,
  loginLocationWithReason,
  parseSignedOutReason,
  signedOutClaims,
  signedOutReason,
} from '../signed-out-reason'

const TOKEN = {
  sub: 'user-1',
  sid: 'session-1',
  tenantId: 'tenant-1',
  orgId: 'org-1',
  email: 'coach@example.test',
  roles: ['vereino_coach', 'vereino_member'],
}

describe('signedOutClaims', () => {
  it('reads the user, the session, the scope and the role names of a full token', () => {
    expect(signedOutClaims(TOKEN)).toEqual({
      userId: 'user-1',
      sessionId: 'session-1',
      scope: { tenantId: 'tenant-1', organizationId: 'org-1' },
      roles: ['vereino_coach', 'vereino_member'],
    })
  })

  it('keeps a missing tenant or organization as null', () => {
    expect(signedOutClaims({ ...TOKEN, tenantId: null, orgId: '' })?.scope).toEqual({
      tenantId: null,
      organizationId: null,
    })
  })

  it('reads nothing from no token, a provisional token or a token without its claims', () => {
    expect(signedOutClaims(null)).toBeNull()
    expect(signedOutClaims(undefined)).toBeNull()
    expect(signedOutClaims({ ...TOKEN, mfa_pending: true })).toBeNull()
    expect(signedOutClaims({ ...TOKEN, sub: '' })).toBeNull()
    expect(signedOutClaims({ ...TOKEN, sid: undefined })).toBeNull()
    expect(signedOutClaims({ ...TOKEN, roles: undefined })).toBeNull()
    expect(signedOutClaims({ ...TOKEN, roles: ['vereino_coach', 7] })).toBeNull()
  })
})

describe('signedOutReason', () => {
  const ended = { sessionEnded: true, holdsRequirementNow: true }

  it('says role_changed when a session signed in without the requirement ended and the person now holds it', () => {
    expect(signedOutReason({ ...ended, tokenRoles: ['vereino_coach', 'vereino_member'] })).toBe('role_changed')
    expect(signedOutReason({ ...ended, tokenRoles: [] })).toBe('role_changed')
  })

  it('says nothing while the session lives or the person does not hold the requirement', () => {
    expect(signedOutReason({ sessionEnded: false, holdsRequirementNow: true, tokenRoles: [] })).toBeNull()
    expect(signedOutReason({ sessionEnded: true, holdsRequirementNow: false, tokenRoles: [] })).toBeNull()
  })

  it('says nothing for a token whose roles already held the requirement (it was challenged)', () => {
    expect(signedOutReason({ ...ended, tokenRoles: ['vereino_treasurer'] })).toBeNull()
    expect(signedOutReason({ ...ended, tokenRoles: ['vereino_club_admin', 'vereino_member'] })).toBeNull()
    expect(signedOutReason({ ...ended, tokenRoles: ['superadmin'] })).toBeNull()
  })
})

describe('isLoginLocation', () => {
  it('recognises the sign-in page as a path or an absolute address', () => {
    expect(isLoginLocation('/login?redirect=%2Fclub')).toBe(true)
    expect(isLoginLocation('https://delfin.example.test/login?redirect=%2Fclub')).toBe(true)
  })

  it('refuses any other page and an address that does not parse', () => {
    expect(isLoginLocation('/club')).toBe(false)
    expect(isLoginLocation('https://delfin.example.test/login/extra')).toBe(false)
    expect(isLoginLocation('http://')).toBe(false)
  })
})

describe('loginLocationWithReason', () => {
  it('adds the reason to a path and keeps the redirect', () => {
    expect(loginLocationWithReason('/login?redirect=%2Fclub', 'role_changed')).toBe(
      `/login?redirect=%2Fclub&${SIGNED_OUT_PARAM}=role_changed`,
    )
  })

  it('keeps the origin of an absolute address', () => {
    expect(loginLocationWithReason('https://delfin.example.test/login?redirect=%2Fbackend', 'role_changed')).toBe(
      'https://delfin.example.test/login?redirect=%2Fbackend&signed_out=role_changed',
    )
  })
})

describe('parseSignedOutReason', () => {
  it('accepts only a reason the page can explain', () => {
    expect(parseSignedOutReason('role_changed')).toBe('role_changed')
    expect(parseSignedOutReason('other')).toBeNull()
    expect(parseSignedOutReason(null)).toBeNull()
    expect(parseSignedOutReason(undefined)).toBeNull()
  })
})
