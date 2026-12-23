// Per-route framing seam (#1895; rules in `lib/frameable-routes.ts` and `@vereino/core` `frame-policy.ts`). A module
// declares an embeddable route from its `di.ts` with `registerFrameableRoute` (checked at boot) or a plain `asValue`
// under `clubCore.frameableRoute.<id>`. `frameAncestorsOfRequest` is the resolver the Node server installs for
// `src/proxy.ts` at start (`src/instrumentation.ts`). No module in this repository declares one: without a declaration
// every `/embed` request keeps `SAMEORIGIN`.
import { asValue, type AwilixContainer } from 'awilix'
import type { FrameAncestorsRequest } from '@vereino/core'
import {
  frameableRouteIds,
  frameableRouteProblem,
  frameableRouteToken,
  matchFrameableRoute,
  type FrameableRouteDeclaration,
} from '../lib/frameable-routes'

/** Registers a module's embeddable route; an invalid declaration fails the boot. */
export function registerFrameableRoute(container: AwilixContainer, declaration: FrameableRouteDeclaration): void {
  const problem = frameableRouteProblem(declaration)
  if (problem) throw new Error(`[internal] frameable route ${declaration.id}: ${problem}`)
  container.register({ [frameableRouteToken(declaration.id)]: asValue(declaration) })
}

/** The valid declarations registered in the container (an invalid one is skipped); empty when no module declares one. */
export function registeredFrameableRoutes(container: AwilixContainer): FrameableRouteDeclaration[] {
  const routes: FrameableRouteDeclaration[] = []
  for (const id of frameableRouteIds(Object.keys(container.registrations))) {
    const value: unknown = container.resolve(frameableRouteToken(id))
    if (frameableRouteProblem(value) === null && (value as FrameableRouteDeclaration).id === id) {
      routes.push(value as FrameableRouteDeclaration)
    }
  }
  return routes
}

/**
 * The answer of the declaration that covers the request's path, or an empty list when none does. `container` builds
 * the request container (the app's bootstrap in the server). The caller (`requestFrameAncestors` of `@vereino/core`)
 * checks the answer, applies the timeout and keeps `SAMEORIGIN` on any failure.
 */
export async function frameAncestorsOfRequest(
  request: FrameAncestorsRequest,
  container: () => Promise<AwilixContainer>,
): Promise<readonly string[]> {
  const scope = await container()
  const route = matchFrameableRoute(request.pathname, registeredFrameableRoutes(scope))
  if (!route) return []
  return route.frameAncestors({ pathname: request.pathname, hostHeader: request.hostHeader, container: scope })
}
