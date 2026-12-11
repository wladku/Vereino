// The strip of the feature deny list (operator CRM spec DD-CR03, REQ-CR02; #1444): removes the denied features
// (`lib/feature-deny.ts`) from every role and user ACL of a tenant other than the operator tenant. It runs at the end of
// `foundation sync-role-acls-if-changed` for every tenant the platform sync visited, after `club_core`'s `createClub`
// for the new club, and `foundation acl-deny status` reports what is left (counts only, no names). It reads and writes
// only `role_acls` and `user_acls`, one tenant at a time, from the shell or the club creation; never from a request.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { RoleAcl, UserAcl } from '@open-mercato/core/modules/auth/data/entities'
import { createLogger } from '@open-mercato/shared/lib/logger'
import {
  DENIED_FEATURE_PATTERNS,
  denyAllowedTenantId,
  denyAppliesToTenant,
  withoutDeniedFeatures,
} from '../lib/feature-deny'

type Env = Readonly<Record<string, string | undefined>>

const logger = createLogger('foundation').child({ component: 'acl-deny' })

export type AclDenyCounts = { tenantId: string; roleAcls: number; userAcls: number }

type AclRow = { featuresJson?: unknown }

function offending(rows: readonly AclRow[]): AclRow[] {
  return rows.filter((row) => withoutDeniedFeatures(row.featuresJson, DENIED_FEATURE_PATTERNS).removed.length > 0)
}

async function aclRowsOf(em: EntityManager, tenantId: string) {
  const [roleAcls, userAcls] = await Promise.all([
    em.find(RoleAcl, { tenantId, deletedAt: null }),
    em.find(UserAcl, { tenantId, deletedAt: null }),
  ])
  return { roleAcls, userAcls }
}

/** Clears the tenant's cached features in the app processes, so a stripped feature stops working at once. */
async function invalidateTenantCache(container: AwilixContainer, tenantId: string): Promise<void> {
  if (!container.hasRegistration('rbacService')) return
  try {
    const rbac = container.resolve<{ invalidateTenantCache(tenantId: string): Promise<void> }>('rbacService')
    await rbac.invalidateTenantCache(tenantId)
  } catch (error: unknown) {
    // The request guard refuses the CRM anyway; the cache entries expire on their own.
    logger.warn('The feature cache of the tenant was not cleared after the strip', { tenantId, err: error })
  }
}

/**
 * Removes the denied features from every role and user ACL of `tenantId`, unless it is the operator tenant. Returns
 * how many rows changed (0 and 0 for the operator tenant or a tenant with nothing to strip). Idempotent.
 */
export async function stripDeniedFeatures(
  container: AwilixContainer,
  tenantId: string,
  env: Env = process.env,
): Promise<AclDenyCounts> {
  const counts: AclDenyCounts = { tenantId, roleAcls: 0, userAcls: 0 }
  if (!denyAppliesToTenant(tenantId, denyAllowedTenantId(env))) return counts
  const em = container.resolve<EntityManager>('em').fork()
  const { roleAcls, userAcls } = await aclRowsOf(em, tenantId)
  for (const row of offending(roleAcls) as RoleAcl[]) {
    row.featuresJson = withoutDeniedFeatures(row.featuresJson).kept as string[]
    counts.roleAcls += 1
  }
  for (const row of offending(userAcls) as UserAcl[]) {
    row.featuresJson = withoutDeniedFeatures(row.featuresJson).kept as string[]
    counts.userAcls += 1
  }
  if (counts.roleAcls + counts.userAcls === 0) return counts
  await em.flush()
  await invalidateTenantCache(container, tenantId)
  return counts
}

/**
 * The offending rows of every tenant the deny list applies to (shell only, `foundation acl-deny status`): one entry per
 * tenant with at least one role or user ACL that still holds a denied feature; counts only.
 */
export async function aclDenyStatus(container: AwilixContainer, env: Env = process.env): Promise<AclDenyCounts[]> {
  const em = container.resolve<EntityManager>('em').fork()
  const allowed = denyAllowedTenantId(env)
  const [roleAcls, userAcls] = await Promise.all([
    em.find(RoleAcl, { deletedAt: null }),
    em.find(UserAcl, { deletedAt: null }),
  ])
  const byTenant = new Map<string, AclDenyCounts>()
  const count = (tenantId: string | null | undefined, key: 'roleAcls' | 'userAcls') => {
    if (!tenantId || !denyAppliesToTenant(tenantId, allowed)) return
    const entry = byTenant.get(tenantId) ?? { tenantId, roleAcls: 0, userAcls: 0 }
    entry[key] += 1
    byTenant.set(tenantId, entry)
  }
  for (const row of offending(roleAcls) as RoleAcl[]) count(row.tenantId, 'roleAcls')
  for (const row of offending(userAcls) as UserAcl[]) count(row.tenantId, 'userAcls')
  return [...byTenant.values()].sort((a, b) => a.tenantId.localeCompare(b.tenantId))
}

/**
 * The strip for every tenant that still holds a denied feature (the end of `foundation sync-role-acls-if-changed`,
 * which visits every tenant through the platform sync just before). Returns the changed counts per tenant.
 */
export async function stripDeniedFeaturesEverywhere(
  container: AwilixContainer,
  env: Env = process.env,
): Promise<AclDenyCounts[]> {
  const stripped: AclDenyCounts[] = []
  for (const { tenantId } of await aclDenyStatus(container, env)) {
    stripped.push(await stripDeniedFeatures(container, tenantId, env))
  }
  return stripped
}
