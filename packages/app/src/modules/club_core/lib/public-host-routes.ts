// Host-to-path seam for a module's public pages (#1893, epic #1840). A module may declare, from its `di.ts`, a host
// pattern `<slug>.<domain>` under a public domain of its own and the public path prefix it maps to: a request on such a
// host for `<path>` renders the module's frontend page `<pathPrefix>/<slug><path>` while the address bar keeps the
// host's URL. The module supplies the domain (from the environment; null keeps the pattern off) and the slug validator;
// a host that matches with a slug the validator refuses is not found. The pattern is consulted only on an instance with
// a club domain and only for a host that is neither a club's address nor the instance's own (`requestHost` answers
// `unknown`, `club-host.ts`), so a one-club instance, every club host and every unmatched host behave exactly as before. The declaration lives under `publicHostRouteToken(id)` (`clubCore.publicHostRoute.<id>`), written
// with `registerPublicHostRoute` (`services/public-host-routes.ts`) or a plain `asValue`. Pure: the environment, the
// host header and the declarations are passed in.
import { clubDomain } from '@vereino/core'
import type { RequestHost } from './club-host'

type Env = Readonly<Record<string, string | undefined>>

export const PUBLIC_HOST_ROUTE_TOKEN_PREFIX = 'clubCore.publicHostRoute.'

export type PublicHostRouteDeclaration = {
  /** Unique id, e.g. `<module>.<site>`; the DI token's suffix. */
  id: string
  /**
   * The public domain the slugs live under, as `host[:port]` (a scheme and a trailing slash are dropped), or null to
   * keep the pattern off on this instance. Never the club domain itself: a club's address stays a club's address.
   */
  domain: (env: Env) => string | null
  /** The path the host maps to, without the slug: `/<segment>[/<segment>…]`, never under a reserved app path. */
  pathPrefix: string
  /** Whether a slug names something the module serves; a refusal (or a failure) answers 404. */
  isValidSlug: (slug: string) => boolean | Promise<boolean>
}

/** What a declared pattern does with a request: render `pathname` instead, or answer 404. */
export type PublicHostOutcome = { kind: 'path'; pathname: string; routeId: string } | { kind: 'not_found' }

export function publicHostRouteToken(id: string): string {
  return `${PUBLIC_HOST_ROUTE_TOKEN_PREFIX}${id}`
}

/** The declaration ids among DI registration names. */
export function publicHostRouteIds(registrationNames: readonly string[]): string[] {
  return registrationNames
    .filter((name) => name.startsWith(PUBLIC_HOST_ROUTE_TOKEN_PREFIX))
    .map((name) => name.slice(PUBLIC_HOST_ROUTE_TOKEN_PREFIX.length))
}

const ID = /^[a-z][a-z0-9_]*(\.[a-z0-9_-]+)+$/
const PATH_PREFIX = /^(\/[a-z0-9][a-z0-9-]*)+$/
/** One DNS label: the slug part of a host. */
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

/** First path segments a declared prefix may not take: the app's own routes and the public club pages. */
export const RESERVED_PATH_SEGMENTS: ReadonlySet<string> = new Set([
  'api',
  'backend',
  'club',
  'p',
  'login',
  'reset',
  'start',
  'offline',
  'manifest.webmanifest',
  'app-icon',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Why a declaration may not be used, or null when it is valid. */
export function publicHostRouteProblem(value: unknown): string | null {
  if (!isRecord(value)) return 'declaration'
  const { id, domain, pathPrefix, isValidSlug } = value
  if (typeof id !== 'string' || !ID.test(id)) return 'id'
  if (typeof domain !== 'function') return 'domain'
  if (typeof pathPrefix !== 'string' || !PATH_PREFIX.test(pathPrefix)) return 'pathPrefix'
  if (RESERVED_PATH_SEGMENTS.has(pathPrefix.split('/')[1])) return 'pathPrefix'
  if (typeof isValidSlug !== 'function') return 'isValidSlug'
  return null
}

/** `domain` as `host[:port]`, lower-case, without a scheme or a trailing slash; null when empty. */
function normalizedDomain(domain: string | null): string | null {
  const value =
    domain
      ?.trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/+$/, '') ?? ''
  return value === '' ? null : value
}

/** The slug `hostHeader` names under `domain`, or null when the host is not `<one label>.<domain>`. */
export function slugUnderDomain(hostHeader: string, domain: string): string | null {
  const raw = hostHeader.trim().toLowerCase()
  // A domain written with a port is matched with the port; one without matches on any port (as `requestHost`).
  const host = domain.includes(':') ? raw : raw.replace(/:\d+$/, '')
  if (!host.endsWith(`.${domain}`)) return null
  const label = host.slice(0, -(domain.length + 1))
  return LABEL.test(label) ? label : null
}

/**
 * The declaration whose pattern the host matches, with the slug, or null. Only an `unknown` host is considered (no
 * club's address, not the instance's, and a club domain is configured); a declaration whose domain is off, or is the
 * club domain, never matches. Declarations are tried in id order, so the first match is stable.
 */
export function matchPublicHostRoute(input: {
  hostHeader: string | null | undefined
  host: RequestHost
  routes: readonly PublicHostRouteDeclaration[]
  env: Env
}): { route: PublicHostRouteDeclaration; slug: string } | null {
  if (input.host.kind !== 'unknown' || !input.hostHeader) return null
  const clubs = clubDomain(input.env)
  const sorted = [...input.routes].sort((a, b) => a.id.localeCompare(b.id))
  for (const route of sorted) {
    let domain: string | null
    try {
      domain = normalizedDomain(route.domain(input.env))
    } catch {
      domain = null
    }
    if (!domain || domain === clubs) continue
    const slug = slugUnderDomain(input.hostHeader, domain)
    if (slug) return { route, slug }
  }
  return null
}

/** The module path a request path maps to: `<pathPrefix>/<slug><pathname>` (`/` maps to `<pathPrefix>/<slug>`). */
export function publicHostPath(pathPrefix: string, slug: string, pathname: string): string {
  const rest = `/${pathname.replace(/^\/+/, '')}`.replace(/\/+$/, '')
  return `${pathPrefix}/${slug}${rest}`
}

/**
 * What a request on `hostHeader` for `pathname` renders under the declared patterns: null when no pattern matches (the
 * request goes on exactly as before), the mapped path for a valid slug, and not found for a slug the module refuses or
 * whose check fails.
 */
export async function resolvePublicHostRoute(input: {
  hostHeader: string | null | undefined
  host: RequestHost
  routes: readonly PublicHostRouteDeclaration[]
  pathname: string
  env: Env
}): Promise<PublicHostOutcome | null> {
  const match = matchPublicHostRoute(input)
  if (!match) return null
  let valid = false
  try {
    // Only a literal `true` counts: a module's untyped answer never opens a host by being truthy.
    const answer: unknown = await match.route.isValidSlug(match.slug)
    valid = answer === true
  } catch {
    valid = false
  }
  if (!valid) return { kind: 'not_found' }
  return {
    kind: 'path',
    pathname: publicHostPath(match.route.pathPrefix, match.slug, input.pathname),
    routeId: match.route.id,
  }
}
