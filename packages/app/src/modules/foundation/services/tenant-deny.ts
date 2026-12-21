// The public face of the generic deny seams (#1744; `lib/tenant-deny.ts` holds the registry and the rules): the same
// functions with the platform's caller (`AuthContext`) and the Awilix container bound, as `@/modules/foundation`
// exports them to optional packages and the catch-alls.
import type { AwilixContainer } from 'awilix'
import type { AuthContext } from '@open-mercato/shared/lib/auth/server'
import * as deny from '../lib/tenant-deny'

export type TenantPrefixDenyCall = deny.TenantPrefixDenyCall<AuthContext, AwilixContainer>
export type TenantPrefixDenyEntry = deny.TenantPrefixDenyEntry<AuthContext, AwilixContainer>
export type FeatureDenyEntry = deny.FeatureDenyEntry<AwilixContainer>

/**
 * Closes API and panel prefixes to the callers `entry.allows` refuses: the API catch-all answers 404, the panel page
 * catch-all shows the not-found page. Call it at the top level of the module's `di.ts`.
 */
export function registerTenantPrefixDeny(entry: TenantPrefixDenyEntry): void {
  deny.registerTenantPrefixDeny(entry)
}

/**
 * Strips `entry.features` from the role and user ACLs of every tenant `entry.appliesToTenant` names, at the end of
 * `foundation sync-role-acls-if-changed` and when a club is created. Call it at the top level of the module's `di.ts`.
 */
export function registerFeatureDeny(entry: FeatureDenyEntry): void {
  deny.registerFeatureDeny(entry)
}

/** True when a registered tenant prefix deny refuses `path` (`/api/…` or `/backend/…`) to the caller. */
export function tenantPrefixDenied(
  kind: deny.PrefixKind,
  path: string,
  auth: () => Promise<AuthContext>,
  container: () => Promise<AwilixContainer>,
): Promise<boolean> {
  return deny.tenantPrefixDenied(kind, path, auth, container)
}

/** The order of the backend page catch-all's checks with the platform's caller bound (#1822). */
export function backendPageGate(options: {
  requireAuth: boolean
  signIn: () => Promise<AuthContext>
  prefixDenied: () => Promise<boolean>
  accessAllowed: (auth: NonNullable<AuthContext>) => Promise<boolean>
}): Promise<deny.BackendPageGateOutcome> {
  return deny.backendPageGate<NonNullable<AuthContext>>(options)
}

/** The registered feature denies with the container type bound. */
export function registeredFeatureDenies(): FeatureDenyEntry[] {
  return deny.featureDenies()
}
