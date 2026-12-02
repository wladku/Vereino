// The sign-in landing of the operator (#999), used by the `pilot_register.operator-landing` API interceptor on
// `POST /api/auth/login`: a session of the configured operator tenant and organization whose user holds
// `pilot_register.view` there lands on Operator › Pilots instead of the club dashboard (`operatorLandingApplies`).
// Club accounts and the superadmin never match the operator scope, so their landing is untouched.
import type { AwilixContainer } from 'awilix'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import { verifyJwt } from '@open-mercato/shared/lib/auth/jwt'
import { operatorLandingApplies, PILOTS_HREF } from '../lib/operator-landing'
import { readOperatorScope } from '../lib/operator-scope'

type SessionClaims = { userId: string; tenantId: string; organizationId: string }

/** The user, tenant and home organization of the access token the sign-in just issued (verified). */
function claimsOf(token: unknown): SessionClaims | null {
  if (typeof token !== 'string' || token.length === 0) return null
  const payload = verifyJwt(token)
  const userId = typeof payload?.sub === 'string' ? payload.sub : null
  const tenantId = typeof payload?.tenantId === 'string' ? payload.tenantId : null
  const organizationId = typeof payload?.orgId === 'string' ? payload.orgId : null
  return userId && tenantId && organizationId ? { userId, tenantId, organizationId } : null
}

/**
 * The register's address when a successful sign-in answer belongs to the operator, or null to keep the answer. The
 * operator scope comes from the environment only (never from the request).
 */
export async function operatorLandingRedirect(
  container: AwilixContainer,
  body: Record<string, unknown>,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<string | null> {
  if (body.ok !== true) return null
  const claims = claimsOf(body.token)
  const operator = readOperatorScope(env)
  const session = claims ? { tenantId: claims.tenantId, organizationId: claims.organizationId } : null
  if (!claims || !operatorLandingApplies({ redirect: body.redirect, session, operator })) return null
  const rbac = container.resolve<RbacService>('rbacService')
  const allowed = await rbac.userHasAllFeatures(claims.userId, ['pilot_register.view'], {
    tenantId: claims.tenantId,
    organizationId: claims.organizationId,
  })
  return allowed ? PILOTS_HREF : null
}
