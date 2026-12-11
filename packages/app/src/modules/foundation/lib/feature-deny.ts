// The feature deny list (operator CRM spec DD-CR03, REQ-CR02; #1444): features that the platform's role defaults hand
// to every tenant's `admin` and `employee` roles (the upstream `customers` and `feature_toggles` setups), but that only
// the operator tenant may hold. Every club administrator holds the platform `admin` role, so after each role-ACL sync
// and each club creation the strip (`services/acl-deny.ts`) removes these features from every role and user ACL of any
// other tenant. Pure: the ACL rows and the environment are passed in.

/**
 * The denied feature patterns: a pattern ending in `.*` covers that module's every feature (and the wildcard entry
 * itself); any other pattern is one exact feature id. A new upstream feature of the module is covered without a change.
 */
export const DENIED_FEATURE_PATTERNS: readonly string[] = ['customers.*', 'feature_toggles.*']

/**
 * The environment variable naming the one tenant that may hold the denied features: the operator tenant of the pilot
 * register (DD-PR01). Read here by name because `foundation` may not import the business module that owns it.
 */
export const DENY_ALLOWED_TENANT_ENV = 'VEREINO_OPERATOR_TENANT_ID'

type Env = Readonly<Record<string, string | undefined>>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The tenant that may hold the denied features, or null when none (or no UUID) is configured: every tenant denied. */
export function denyAllowedTenantId(env: Env): string | null {
  const value = env[DENY_ALLOWED_TENANT_ENV]?.trim().toLowerCase() ?? ''
  return UUID.test(value) ? value : null
}

/** True when `feature` is a denied feature id or a wildcard entry that reaches one. */
export function isDeniedFeature(feature: string, patterns: readonly string[] = DENIED_FEATURE_PATTERNS): boolean {
  return patterns.some((pattern) => {
    if (!pattern.endsWith('.*')) return feature === pattern
    const prefix = pattern.slice(0, -1)
    return feature.startsWith(prefix)
  })
}

/** True when the deny list applies to `tenantId`: always, unless it is the configured allowed tenant (fail closed). */
export function denyAppliesToTenant(tenantId: string | null, allowedTenantId: string | null): boolean {
  return !allowedTenantId || tenantId !== allowedTenantId
}

/**
 * The features of one ACL row without the denied ones. `features` is the row's `features_json` as stored (null or a
 * non-array keeps nothing to strip); `removed` lists what went, in the row's order.
 */
export function withoutDeniedFeatures(
  features: unknown,
  patterns: readonly string[] = DENIED_FEATURE_PATTERNS,
): { kept: unknown[]; removed: string[] } {
  if (!Array.isArray(features)) return { kept: [], removed: [] }
  const kept: unknown[] = []
  const removed: string[] = []
  for (const feature of features) {
    if (typeof feature === 'string' && isDeniedFeature(feature, patterns)) removed.push(feature)
    else kept.push(feature)
  }
  return { kept, removed }
}

/** `foundation acl-deny status` takes no option; anything else is a usage error. */
export function parseAclDenyArgs(argv: readonly string[]): { action: 'status' } | { error: string } {
  const [action, ...rest] = argv
  if (action !== 'status') return { error: action ? `unknown action ${action}` : 'missing action' }
  if (rest.length > 0) return { error: `unknown argument ${rest[0]}` }
  return { action }
}
