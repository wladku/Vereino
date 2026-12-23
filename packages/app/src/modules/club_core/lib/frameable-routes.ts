// Per-route framing seam (#1895, epic #1840; framing rules in `@vereino/core` `frame-policy.ts`). A module may declare,
// from its `di.ts`, that its public pages under a path prefix in the reserved namespace `/embed` are embeddable, with a
// resolver that answers, per request, the origins that may frame them. `src/proxy.ts` then sends
// `frame-ancestors 'self' <origins>` without `X-Frame-Options`; an empty, invalid or failed answer keeps `SAMEORIGIN`.
// The declaration lives under `frameableRouteToken(id)` (`clubCore.frameableRoute.<id>`), written with
// `registerFrameableRoute` (`services/frameable-routes.ts`) or a plain `asValue`. Pure: the declarations are passed in.
import type { AwilixContainer } from 'awilix'
import { EMBED_PATH_PREFIX } from '@vereino/core'

export const FRAMEABLE_ROUTE_TOKEN_PREFIX = 'clubCore.frameableRoute.'

/** What a declaration learns about the request: its path, its `Host` header and a request container. */
export type FrameableRouteRequest = {
  /** The request path as the browser asked for it (under `pathPrefix`). */
  pathname: string
  /** The raw `Host` header, or null without one; the module decides what it names (for example a slug's host). */
  hostHeader: string | null
  /** A request container of the app, to read the module's own data in the scope the module derives. */
  container: AwilixContainer
}

export type FrameableRouteDeclaration = {
  /** Unique id, e.g. `<module>.<page>`; the DI token's suffix. */
  id: string
  /** The embeddable path: `/embed/<segment>[/<segment>…]`; the prefix itself and every path below it match. */
  pathPrefix: string
  /**
   * The origins (`https://host[:port]`) that may frame this request. An empty list keeps `SAMEORIGIN`; a list with any
   * entry that is not exactly one origin, or with more than 32 entries, is refused as a whole.
   */
  frameAncestors: (request: FrameableRouteRequest) => readonly string[] | Promise<readonly string[]>
}

export function frameableRouteToken(id: string): string {
  return `${FRAMEABLE_ROUTE_TOKEN_PREFIX}${id}`
}

/** The declaration ids among DI registration names. */
export function frameableRouteIds(registrationNames: readonly string[]): string[] {
  return registrationNames
    .filter((name) => name.startsWith(FRAMEABLE_ROUTE_TOKEN_PREFIX))
    .map((name) => name.slice(FRAMEABLE_ROUTE_TOKEN_PREFIX.length))
}

const ID = /^[a-z][a-z0-9_]*(\.[a-z0-9_-]+)+$/
const SEGMENTS = /^(\/[a-z0-9][a-z0-9-]*)+$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Why a declaration may not be used, or null when it is valid. */
export function frameableRouteProblem(value: unknown): string | null {
  if (!isRecord(value)) return 'declaration'
  const { id, pathPrefix, frameAncestors } = value
  if (typeof id !== 'string' || !ID.test(id)) return 'id'
  if (
    typeof pathPrefix !== 'string' ||
    !pathPrefix.startsWith(`${EMBED_PATH_PREFIX}/`) ||
    !SEGMENTS.test(pathPrefix.slice(EMBED_PATH_PREFIX.length))
  ) {
    return 'pathPrefix'
  }
  if (typeof frameAncestors !== 'function') return 'frameAncestors'
  return null
}

/**
 * The declaration whose prefix covers `pathname`, or null. The longest prefix wins; among equal prefixes the first id,
 * so the match is stable.
 */
export function matchFrameableRoute(
  pathname: string,
  routes: readonly FrameableRouteDeclaration[],
): FrameableRouteDeclaration | null {
  const covering = routes.filter(
    (route) => pathname === route.pathPrefix || pathname.startsWith(`${route.pathPrefix}/`),
  )
  covering.sort((a, b) => b.pathPrefix.length - a.pathPrefix.length || a.id.localeCompare(b.id))
  return covering[0] ?? null
}
