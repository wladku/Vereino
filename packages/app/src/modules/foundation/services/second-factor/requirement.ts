// Whether a user holds the staff second-factor requirement (spec DD-2F02; #736): the ACL feature
// `foundation.second_factor.required`, checked wildcard-aware through RBAC (the super-admin's unrestricted ACL holds
// it, Q-2F02). Guardian account spec BR-GA7 (#1139): also when any club account linked to the user's account holds it
// (the optional `foundation.sessionPolicy` hook; a failing hook throws, so every caller fails closed). Kept free of
// Next.js imports: the reset command and the operator CLI load it in plain Node.
import type { AwilixContainer } from 'awilix'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import { SECOND_FACTOR_REQUIRED_FEATURE } from '@vereino/core'
import { linkedSessionRule } from '../session-policy'

/** True when the user holds the requirement in `scope`, or a linked club account of the user holds it in its club. */
export async function holdsSecondFactorRequirement(
  container: AwilixContainer,
  userId: string,
  scope: { tenantId: string | null; organizationId: string | null },
): Promise<boolean> {
  const rbac = container.resolve<RbacService>('rbacService')
  if (await rbac.userHasAllFeatures(userId, [SECOND_FACTOR_REQUIRED_FEATURE], scope)) return true
  return (await linkedSessionRule(container, userId, scope)).secondFactorRequired
}
