// Why a browser was signed out (#1152): the pure rules behind `?signed_out=` on `/login`. A role that brings the staff
// second-factor requirement ends the person's sessions, which were never challenged (DD-2F10, #736; across linked clubs
// the strictest-role rule of the guardian account spec, BR-GA7). The next page load then reaches `/login` through the
// platform's session refresh with nothing saying why. The refresh wrapper (`services/signed-out-reason.ts`) reads the
// browser's last access token and, when these rules say so, adds the reason to the `/login` address; the sign-in page
// turns it into one sentence. The reason only explains; it never decides anything about access.
import { gainsSecondFactorRequirement } from '@vereino/core'

/** The `/login` query parameter that carries the reason. */
export const SIGNED_OUT_PARAM = 'signed_out'

/** The reasons the sign-in page can explain. */
export const SIGNED_OUT_REASONS = ['role_changed'] as const
export type SignedOutReason = (typeof SIGNED_OUT_REASONS)[number]

/** The platform's super-administrator role: it holds the requirement through its unrestricted ACL (Q-2F02). */
const SUPERADMIN_ROLE = 'superadmin'

/** What the reason is read from: the claims of the browser's last (signed, unexpired) access token. */
export type SignedOutClaims = {
  userId: string
  sessionId: string
  scope: { tenantId: string | null; organizationId: string | null }
  roles: string[]
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const textOrNull = (value: unknown): string | null => (isText(value) ? value : null)

/**
 * The claims of a verified access token, or null when it cannot tell a reason: no token, a provisional `mfa_pending`
 * token (an unfinished sign-in, not an ended session), or a token without its user, session or role names.
 */
export function signedOutClaims(payload: Record<string, unknown> | null | undefined): SignedOutClaims | null {
  if (!payload || payload.mfa_pending === true) return null
  const { sub, sid, roles } = payload
  if (!isText(sub) || !isText(sid) || !Array.isArray(roles) || !roles.every(isText)) return null
  return {
    userId: sub,
    sessionId: sid,
    scope: { tenantId: textOrNull(payload.tenantId), organizationId: textOrNull(payload.orgId) },
    roles: [...roles],
  }
}

/**
 * `role_changed` when the token's session was ended and the person now holds the second-factor requirement that the
 * roles named in the token did not bring: the session was signed in without a code and a role change ended it. A token
 * whose roles already held the requirement (a treasurer, a super-administrator) was challenged, so its ended session
 * has another cause (a second-factor reset, an operator's end of sessions) and gets no reason.
 */
export function signedOutReason(input: {
  sessionEnded: boolean
  holdsRequirementNow: boolean
  tokenRoles: readonly string[]
}): SignedOutReason | null {
  if (!input.sessionEnded || !input.holdsRequirementNow) return null
  if (input.tokenRoles.includes(SUPERADMIN_ROLE)) return null
  if (gainsSecondFactorRequirement([], input.tokenRoles)) return null
  return 'role_changed'
}

const BASE = 'http://vereino.invalid'

/** True when `location` (absolute or a path) is the sign-in page. */
export function isLoginLocation(location: string): boolean {
  try {
    return new URL(location, BASE).pathname === '/login'
  } catch {
    return false
  }
}

/** `location` with the reason added; the rest of the address (origin, `redirect`) stays as it was. */
export function loginLocationWithReason(location: string, reason: SignedOutReason): string {
  const url = new URL(location, BASE)
  url.searchParams.set(SIGNED_OUT_PARAM, reason)
  return url.origin === BASE ? `${url.pathname}${url.search}${url.hash}` : url.toString()
}

/** The reason in a `/login` query value, or null for anything the page cannot explain. */
export function parseSignedOutReason(value: string | null | undefined): SignedOutReason | null {
  return (SIGNED_OUT_REASONS as readonly string[]).includes(value ?? '') ? (value as SignedOutReason) : null
}
