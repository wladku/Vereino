// Generic deny seams for optional packages (#1744; owner decision of 2026-12-18: "generic public services with neutral
// names"). An optional package closes routes, pages and features for some tenants without editing the core:
//
// - a tenant prefix deny (`registerTenantPrefixDeny`): the API catch-all answers 404 and the backend page catch-all
//   shows the not-found page when a registered prefix matches and the entry's `allows` says no. It runs alongside the
//   optional DI `apiRequestGuard`, never instead of it, and several entries compose (any refusal wins);
// - a feature deny (`registerFeatureDeny`): the denied features are stripped from the role and user ACLs of every
//   tenant the entry applies to, at the end of `foundation sync-role-acls-if-changed` and when a club is created; the
//   entries are part of the role-ACL hash, so a changed entry re-runs the sync.
//
// Register at module load, at the top level of the optional module's `di.ts` (the generated DI registry imports every
// `di.ts` when the app boots, before the first request): a registration made only inside `register(container)` is
// missed by a request served before the first container. Registering the same `id` again replaces the entry, so a
// hot reload or a second import never duplicates it. With no entry registered nothing changes anywhere.
//
// The registry lives on `globalThis`, so the route bundles and the CLI that each load their own copy of this file share
// it. This file is pure apart from that store: no database; the container is only handed to the entries' callbacks.
// Pure (engineering standards S4.9): the caller and the container are type parameters here; `services/tenant-deny.ts`
// binds them to the platform's `AuthContext` and the Awilix container and is what the public entry exports.

/** What an entry's `allows` gets: the caller (null without a session) and a request container. */
export type TenantPrefixDenyCall<Auth = unknown, Container = unknown> = { auth: Auth; container: Container }

export type TenantPrefixDenyEntry<Auth = unknown, Container = unknown> = {
  /** Stable id of the entry, e.g. `pkg.routes`; registering the same id again replaces it. */
  id: string
  /** Full API paths, each starting with `/api/` and naming at least one segment, e.g. `/api/pkg`. */
  apiPrefixes: string[]
  /** Full panel paths, each starting with `/backend/` and naming at least one segment, e.g. `/backend/pkg`. */
  pagePrefixes: string[]
  /** True when the caller may reach the prefixes. */
  allows: (call: TenantPrefixDenyCall<Auth, Container>) => Promise<boolean>
}

export type FeatureDenyEntry<Container = unknown> = {
  /** Stable id of the entry; registering the same id again replaces it. */
  id: string
  /**
   * Feature ids to strip, e.g. `pkg.view`, or a module wildcard `pkg.*` (every feature of `pkg`). A granted wildcard
   * that would cover a denied feature (`pkg.*` for `pkg.view`, or `*`) is stripped as well: it would grant it.
   */
  features: string[]
  /** True when the entry applies to the tenant; its role and user ACLs then lose the features. */
  appliesToTenant: (tenantId: string, container: Container) => Promise<boolean>
}

export type PrefixKind = 'api' | 'page'

type DenyStore = { prefixes: Map<string, TenantPrefixDenyEntry>; features: Map<string, FeatureDenyEntry> }
type Loose<T> = { [K in keyof T]?: unknown }

const STORE_KEY = Symbol.for('vereino.foundation.tenantDeny')
const ENTRY_ID = /^[a-z][a-z0-9_]*(\.[a-z0-9_-]+)*$/
const FEATURE = /^[a-z][a-z0-9_]*(\.[a-z0-9_-]+)*(\.\*)?$/
const ROOTS: Record<PrefixKind, string> = { api: '/api/', page: '/backend/' }

function store(): DenyStore {
  const holder = globalThis as unknown as Record<symbol, DenyStore | undefined>
  let current = holder[STORE_KEY]
  if (!current) {
    current = { prefixes: new Map(), features: new Map() }
    holder[STORE_KEY] = current
  }
  return current
}

function invalid(kind: string, id: string, detail: string): Error {
  return new Error(`[internal] deny registration rejected: ${kind} ${id}: ${detail}`)
}

/**
 * `/api/Pkg/` → `/api/pkg`; throws on a path outside the root, a bare root, `..`, `//`, a query or a wildcard. Stored in
 * lower case: the platform route matcher (`matchRoutePattern`) compares path segments ignoring case, so the deny does
 * too (#1957).
 */
function normalizePrefix(kind: PrefixKind, id: string, prefix: string): string {
  const root = ROOTS[kind]
  const trimmed = (prefix.endsWith('/') ? prefix.slice(0, -1) : prefix).toLowerCase()
  const rest = trimmed.startsWith(root) ? trimmed.slice(root.length) : ''
  if (!rest || !/^[a-z0-9_-]+(\/[a-z0-9_-]+)*$/.test(rest)) {
    throw invalid('tenant prefix', id, `invalid ${kind} prefix ${prefix}`)
  }
  return trimmed
}

function entryId(kind: string, entry: { id?: unknown } | undefined): string {
  const id = entry?.id
  if (typeof id !== 'string' || !ENTRY_ID.test(id)) throw invalid(kind, String(id), 'invalid id')
  return id
}

/**
 * Registers (or replaces, by `id`) a tenant prefix deny. Throws on a malformed id, prefix or callback, or an entry
 * without any prefix, so a typo fails when the module loads instead of leaving a route open.
 */
export function registerTenantPrefixDeny<Auth, Container>(entry: TenantPrefixDenyEntry<Auth, Container>): void {
  const raw = entry as Loose<TenantPrefixDenyEntry> | undefined
  const id = entryId('tenant prefix', raw)
  const allows = raw?.allows
  if (typeof allows !== 'function') throw invalid('tenant prefix', id, 'allows is not a function')
  if (!Array.isArray(raw?.apiPrefixes) || !Array.isArray(raw.pagePrefixes)) {
    throw invalid('tenant prefix', id, 'apiPrefixes and pagePrefixes must be arrays')
  }
  const apiPrefixes = (raw.apiPrefixes as unknown[]).map((prefix) => normalizePrefix('api', id, String(prefix)))
  const pagePrefixes = (raw.pagePrefixes as unknown[]).map((prefix) => normalizePrefix('page', id, String(prefix)))
  if (apiPrefixes.length + pagePrefixes.length === 0) throw invalid('tenant prefix', id, 'no prefix')
  store().prefixes.set(
    id,
    Object.freeze({ id, apiPrefixes, pagePrefixes, allows: allows as TenantPrefixDenyEntry['allows'] }),
  )
}

/** Registers (or replaces, by `id`) a feature deny. Throws on a malformed id, feature or callback, or no feature. */
export function registerFeatureDeny<Container>(entry: FeatureDenyEntry<Container>): void {
  const raw = entry as Loose<FeatureDenyEntry> | undefined
  const id = entryId('feature', raw)
  const appliesToTenant = raw?.appliesToTenant
  if (typeof appliesToTenant !== 'function') throw invalid('feature', id, 'appliesToTenant is not a function')
  const listed = raw?.features
  if (!Array.isArray(listed) || listed.length === 0) throw invalid('feature', id, 'no feature')
  const features: string[] = []
  for (const feature of listed as unknown[]) {
    if (typeof feature !== 'string' || !FEATURE.test(feature)) {
      throw invalid('feature', id, `invalid feature ${String(feature)}`)
    }
    features.push(feature)
  }
  store().features.set(
    id,
    Object.freeze({
      id,
      features: [...new Set(features)].sort(),
      appliesToTenant: appliesToTenant as FeatureDenyEntry['appliesToTenant'],
    }),
  )
}

/** The registered tenant prefix denies, by id. */
export function tenantPrefixDenies(): TenantPrefixDenyEntry[] {
  return [...store().prefixes.values()].sort((a, b) => a.id.localeCompare(b.id))
}

/** The registered feature denies, by id. */
export function featureDenies(): FeatureDenyEntry[] {
  return [...store().features.values()].sort((a, b) => a.id.localeCompare(b.id))
}

/** Removes every registered entry (tests only; an optional package never unregisters). */
export function clearTenantDenies(): void {
  store().prefixes.clear()
  store().features.clear()
}

function prefixMatches(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`)
}

/**
 * The entries one of whose prefixes of `kind` holds `path` (a full path: `/api/…` or `/backend/…`), whatever its letter
 * case: the platform reaches `/API/Pkg` through the route of `/api/pkg`, so the deny must match it too (#1957).
 */
export function matchingPrefixDenies(kind: PrefixKind, path: string): TenantPrefixDenyEntry[] {
  const entries = store().prefixes
  if (entries.size === 0) return []
  const lower = path.toLowerCase()
  const normalized = lower.length > 1 && lower.endsWith('/') ? lower.slice(0, -1) : lower
  return tenantPrefixDenies().filter((entry) =>
    (kind === 'api' ? entry.apiPrefixes : entry.pagePrefixes).some((prefix) => prefixMatches(normalized, prefix)),
  )
}

/**
 * True when a registered entry refuses `path` to the caller: some matching entry's `allows` answers anything but true
 * or throws (fail closed). The caller and the container are loaded only when an entry matches, so with no match nothing
 * is read or created.
 */
export async function tenantPrefixDenied<Auth, Container>(
  kind: PrefixKind,
  path: string,
  auth: () => Promise<Auth>,
  container: () => Promise<Container>,
): Promise<boolean> {
  const matches = matchingPrefixDenies(kind, path)
  if (matches.length === 0) return false
  const call: TenantPrefixDenyCall = { auth: await auth(), container: await container() }
  for (const entry of matches) {
    let allowed: unknown = false
    try {
      allowed = await entry.allows(call)
    } catch {
      allowed = false
    }
    if (allowed !== true) return true
  }
  return false
}

/** What the backend page catch-all does with a matched page: sign in first, not found, access denied, or render it. */
export type BackendPageGateOutcome = 'sign_in' | 'not_found' | 'access_denied' | 'allowed'

/**
 * The order of the backend page catch-all's checks (#1744, #1822). A page that needs a session first sends a caller
 * without one to sign in; then the tenant prefix deny runs, before the page's own role and feature checks, so a caller
 * an entry refuses sees "not found" on a page it may not know of (an operator-only page such as `/backend/customers`)
 * rather than "Access denied"; only then do the role and feature checks run. A page without a session requirement
 * runs only the prefix deny. `prefixDenied` is `tenantPrefixDenied('page', …)`, `accessAllowed` the platform's checks.
 */
export async function backendPageGate<Auth>({
  requireAuth,
  signIn,
  prefixDenied,
  accessAllowed,
}: {
  requireAuth: boolean
  signIn: () => Promise<Auth | null>
  prefixDenied: () => Promise<boolean>
  accessAllowed: (auth: Auth) => Promise<boolean>
}): Promise<BackendPageGateOutcome> {
  if (!requireAuth) return (await prefixDenied()) ? 'not_found' : 'allowed'
  const auth = await signIn()
  if (auth === null) return 'sign_in'
  if (await prefixDenied()) return 'not_found'
  return (await accessAllowed(auth)) ? 'allowed' : 'access_denied'
}

/** True when the granted feature `granted` is, or would grant, a feature matched by the denied pattern `denied`. */
export function featureDenied(granted: string, denied: string): boolean {
  if (granted === denied || granted === '*') return true
  if (denied.endsWith('.*')) {
    const base = denied.slice(0, -2)
    return granted === base || granted.startsWith(`${base}.`)
  }
  // A granted module wildcard (`pkg.*`) covers the denied `pkg.view`.
  return granted.endsWith('.*') && denied.startsWith(granted.slice(0, -1))
}

/** The granted features `denied` removes, in their order; an empty list when none. */
export function deniedFeaturesIn(granted: readonly unknown[], denied: readonly string[]): string[] {
  if (denied.length === 0) return []
  return granted.filter(
    (feature): feature is string =>
      typeof feature === 'string' && denied.some((pattern) => featureDenied(feature, pattern)),
  )
}

/** `granted` without the features `denied` removes, or null when nothing would change. */
export function stripDeniedFeatures(granted: unknown, denied: readonly string[]): string[] | null {
  if (!Array.isArray(granted)) return null
  const removed = deniedFeaturesIn(granted, denied)
  if (removed.length === 0) return null
  return granted.filter((feature) => !removed.includes(feature as string)) as string[]
}

/** The part of the feature denies the role-ACL hash reads: ids and features, sorted. */
export function featureDenyFingerprint(entries: readonly Pick<FeatureDenyEntry, 'id' | 'features'>[]): {
  id: string
  features: string[]
}[] {
  return [...entries]
    .map((entry) => ({ id: entry.id, features: [...entry.features].sort() }))
    .sort((a, b) => a.id.localeCompare(b.id))
}
