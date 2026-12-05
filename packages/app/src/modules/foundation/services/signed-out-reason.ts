// The reason on the platform's session-refresh redirect to `/login` (#1152). When the refresh finds no live session, the
// platform sends the browser to `/login?redirect=…` and clears its cookies; this reads the browser's last access token
// first (its signature and expiry checked as the platform does) and, when `signedOutReason` says so, adds
// `?signed_out=role_changed` to that address. It only explains: any failure keeps the platform's answer unchanged, and the
// session itself was already ended by the role sync (DD-2F10) or, across linked clubs, by the session policy hook (BR-GA7).
//
// Scope: the user, tenant and organization come from the token's own signed claims, never from the request. The session
// is read by the token's `sid` only, and the requirement is checked in the token's scope.
import type { EntityManager } from '@mikro-orm/postgresql'
import { Session, UserRole } from '@open-mercato/core/modules/auth/data/entities'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { verifyJwt } from '@open-mercato/shared/lib/auth/jwt'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { getTelemetryRuntime } from '@open-mercato/shared/lib/telemetry/runtime'
import { gainsSecondFactorRequirement } from '@vereino/core'
import {
  isLoginLocation,
  loginLocationWithReason,
  signedOutClaims,
  signedOutReason,
  type SignedOutReason,
} from '../lib/signed-out-reason'
import { holdsSecondFactorRequirement } from './second-factor/requirement'

function cookieOf(request: Request, name: string): string | null {
  const match = (request.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`))
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

async function reasonOf(request: Request): Promise<SignedOutReason | null> {
  const token = cookieOf(request, 'auth_token')
  if (!token) return null
  const claims = signedOutClaims(verifyJwt(token))
  if (!claims) return null
  const container = await createRequestContainer()
  const em = container.resolve<EntityManager>('em').fork()
  const session = await em.findOne(Session, { id: claims.sessionId, deletedAt: null })
  if (session) return null
  // The user's live role names first: the role sync wrote them in the transaction that ended the session, while the
  // RBAC answer may still come from a cache that the same change has not yet cleared. RBAC then covers a requirement
  // that no local role names (the session policy hook across linked clubs, BR-GA7).
  const links = await findWithDecryption(
    em,
    UserRole,
    { user: claims.userId, deletedAt: null, role: { deletedAt: null } },
    { populate: ['role'] },
    claims.scope,
  )
  const holdsRequirementNow =
    gainsSecondFactorRequirement(
      [],
      links.map((link) => link.role.name),
    ) || (await holdsSecondFactorRequirement(container, claims.userId, claims.scope))
  return signedOutReason({ sessionEnded: true, holdsRequirementNow, tokenRoles: claims.roles })
}

/** The platform's refresh `response`, with the sign-out reason added to its redirect to `/login` when there is one. */
export async function withSignedOutReason(request: Request, response: Response): Promise<Response> {
  const location = response.headers.get('location')
  if (!location || !isLoginLocation(location)) return response
  let reason: SignedOutReason | null
  try {
    reason = await reasonOf(request)
  } catch (error: unknown) {
    getTelemetryRuntime()?.reportError(error, { module: 'foundation', code: 'foundation.signed_out_reason.failed' })
    return response
  }
  if (!reason) return response
  const headers = new Headers(response.headers)
  headers.set('location', loginLocationWithReason(location, reason))
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}
