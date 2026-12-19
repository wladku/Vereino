// The feature deny strip (#1744; `lib/tenant-deny.ts`): removes the features a registered feature deny names from the
// role and user ACLs of one tenant the entry applies to, or of every such tenant. Called at the end of
// `foundation sync-role-acls-if-changed` (every tenant) and by `createClub` (the new club's tenant); `foundation acl-deny
// status` reports what is still present. With no entry registered it reads and writes nothing.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { RoleAcl, UserAcl } from '@open-mercato/core/modules/auth/data/entities'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import { listTenantsWithAcls } from '../data/queries'
import { deniedFeaturesIn, stripDeniedFeatures } from '../lib/tenant-deny'
import { registeredFeatureDenies as featureDenies, type FeatureDenyEntry } from './tenant-deny'

export type DeniedFeatureFinding = {
  tenantId: string
  kind: 'role' | 'user'
  /** The role or user the ACL row belongs to. */
  subjectId: string
  entry: string
  features: string[]
}

export type FeatureDenyStripResult = { tenants: number; rolesChanged: number; usersChanged: number }

type AclRow = {
  id: string
  featuresJson?: string[] | null
  role?: { id: string } | string
  user?: { id: string } | string
}

function subjectIdOf(row: AclRow, kind: 'role' | 'user'): string {
  const ref = kind === 'role' ? row.role : row.user
  return typeof ref === 'string' ? ref : (ref?.id ?? row.id)
}

/** The entries that apply to the tenant; an entry whose check throws or answers no boolean applies (fail closed). */
async function entriesForTenant(container: AwilixContainer, tenantId: string): Promise<FeatureDenyEntry[]> {
  const applying: FeatureDenyEntry[] = []
  for (const entry of featureDenies()) {
    let applies: unknown = true
    try {
      applies = await entry.appliesToTenant(tenantId, container)
    } catch {
      applies = true
    }
    // Anything but an explicit false applies (fail closed).
    if (applies !== false) applying.push(entry)
  }
  return applying
}

async function aclRowsOf(em: EntityManager, tenantId: string) {
  const roles = (await em.find(RoleAcl, { tenantId, deletedAt: null })) as unknown as AclRow[]
  const users = (await em.find(UserAcl, { tenantId, deletedAt: null })) as unknown as AclRow[]
  return { roles, users }
}

/** Strips the applying entries' features from the tenant's role and user ACLs; counts the rows it changed. */
export async function stripDeniedFeaturesInTenant(
  container: AwilixContainer,
  tenantId: string,
): Promise<{ rolesChanged: number; usersChanged: number }> {
  if (featureDenies().length === 0) return { rolesChanged: 0, usersChanged: 0 }
  const entries = await entriesForTenant(container, tenantId)
  if (entries.length === 0) return { rolesChanged: 0, usersChanged: 0 }
  const denied = entries.flatMap((entry) => entry.features)
  const em = container.resolve<EntityManager>('em').fork()
  const { roles, users } = await aclRowsOf(em, tenantId)
  let rolesChanged = 0
  let usersChanged = 0
  for (const row of roles) {
    const next = stripDeniedFeatures(row.featuresJson, denied)
    if (next) {
      row.featuresJson = next
      rolesChanged += 1
    }
  }
  for (const row of users) {
    const next = stripDeniedFeatures(row.featuresJson, denied)
    if (next) {
      row.featuresJson = next
      usersChanged += 1
    }
  }
  if (rolesChanged + usersChanged === 0) return { rolesChanged, usersChanged }
  await em.flush()
  if (container.hasRegistration('rbacService')) {
    await container.resolve<RbacService>('rbacService').invalidateTenantCache(tenantId)
  }
  return { rolesChanged, usersChanged }
}

/** Strips in every tenant holding an ACL (shell only: the listing reads across tenants). */
export async function stripDeniedFeaturesEverywhere(container: AwilixContainer): Promise<FeatureDenyStripResult> {
  const result: FeatureDenyStripResult = { tenants: 0, rolesChanged: 0, usersChanged: 0 }
  if (featureDenies().length === 0) return result
  for (const tenantId of await listTenantsWithAcls(container.resolve<EntityManager>('em'))) {
    const changed = await stripDeniedFeaturesInTenant(container, tenantId)
    if (changed.rolesChanged + changed.usersChanged > 0) result.tenants += 1
    result.rolesChanged += changed.rolesChanged
    result.usersChanged += changed.usersChanged
  }
  return result
}

/** The denied features still present in any tenant's ACLs (shell only); empty when clean or with no entry. */
export async function deniedFeatureFindings(container: AwilixContainer): Promise<DeniedFeatureFinding[]> {
  if (featureDenies().length === 0) return []
  const em = container.resolve<EntityManager>('em').fork()
  const findings: DeniedFeatureFinding[] = []
  for (const tenantId of await listTenantsWithAcls(em)) {
    const entries = await entriesForTenant(container, tenantId)
    if (entries.length === 0) continue
    const { roles, users } = await aclRowsOf(em, tenantId)
    const rows: Array<[AclRow, 'role' | 'user']> = [
      ...roles.map((row): [AclRow, 'role'] => [row, 'role']),
      ...users.map((row): [AclRow, 'user'] => [row, 'user']),
    ]
    for (const [row, kind] of rows) {
      const granted = Array.isArray(row.featuresJson) ? row.featuresJson : []
      for (const entry of entries) {
        const features = deniedFeaturesIn(granted, entry.features)
        if (features.length > 0) {
          findings.push({ tenantId, kind, subjectId: subjectIdOf(row, kind), entry: entry.id, features })
        }
      }
    }
  }
  return findings
}
