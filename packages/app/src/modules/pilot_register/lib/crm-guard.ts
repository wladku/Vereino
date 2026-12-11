// The CRM request guard `pilot_register.crm-operator-only` (operator CRM spec DD-CR04, REQ-CR03; #1444): the upstream
// `customers` module's pages and API routes answer any session outside the operator tenant as unknown — 404 for the API,
// the not-found page for a page — whatever its features, so a feature granted by hand in a club, a future upstream
// default or a missed strip still reaches nothing. An unset operator scope refuses everyone (fail closed). The API and
// page catch-alls (`src/app/api/[...slug]/route.ts`, `src/app/(backend)/backend/[...slug]/page.tsx`) call it before
// the platform's feature check, so a club never sees a 403 that would tell it the route exists. Pure and import-free
// apart from the scope reader, so plain Node and both catch-alls load it.
import { readOperatorScope } from './operator-scope'

type Env = Readonly<Record<string, string | undefined>>

/** The API path prefix of the `customers` module, as the API catch-all sees it (without `/api`). */
export const CRM_API_PREFIXES: readonly string[] = ['/customers']

/**
 * The page prefixes of the `customers` module: its own pages, its task list, the interactions calendar and its
 * settings. A unit test reads the installed module's `backend/` pages and fails when one is outside these prefixes.
 */
export const CRM_PAGE_PREFIXES: readonly string[] = [
  '/backend/customers',
  '/backend/customer-tasks',
  '/backend/calendar',
  '/backend/config/customers',
]

/** Case, repeated and trailing slashes never move a path outside a prefix the route matcher would still reach. */
function underPrefix(pathname: string, prefixes: readonly string[]): boolean {
  const path = pathname
    .toLowerCase()
    .replace(/\/{2,}/g, '/')
    .replace(/(.)\/$/, '$1')
  return prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
}

/** True for an API path (without `/api`) of the CRM. */
export function isCrmApiPath(pathname: string): boolean {
  return underPrefix(pathname, CRM_API_PREFIXES)
}

/** True for a panel page path of the CRM. */
export function isCrmPagePath(pathname: string): boolean {
  return underPrefix(pathname, CRM_PAGE_PREFIXES)
}

/** True when a session of `tenantId` may reach the CRM: only the configured operator tenant. */
export function crmAccessAllowed(tenantId: string | null | undefined, env: Env = process.env): boolean {
  const operator = readOperatorScope(env)
  if (!operator || !tenantId) return false
  return tenantId.trim().toLowerCase() === operator.tenantId
}

/**
 * The guard's decision for one request: `refuse` when the path is the CRM's and the session is outside the operator
 * tenant, else `pass` (the platform's own checks follow). A request without a session is left to the platform (401 or
 * the sign-in redirect).
 */
export function crmGuardDecision(
  call: { kind: 'api' | 'page'; pathname: string; tenantId: string | null | undefined; signedIn: boolean },
  env: Env = process.env,
): 'pass' | 'refuse' {
  const crmPath = call.kind === 'api' ? isCrmApiPath(call.pathname) : isCrmPagePath(call.pathname)
  if (!crmPath || !call.signedIn) return 'pass'
  return crmAccessAllowed(call.tenantId, env) ? 'pass' : 'refuse'
}
