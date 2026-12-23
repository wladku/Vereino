// Host-to-path seam for a module's public pages (#1893; rules in `lib/public-host-routes.ts`). A module declares its
// pattern from its `di.ts` with `registerPublicHostRoute` (checked at boot) or a plain `asValue` under
// `clubCore.publicHostRoute.<id>`; `/` and the frontend catch-all read the valid declarations with
// `registeredPublicHostRoutes`. No module in this repository declares one: without a declaration nothing changes.
import { asValue, type AwilixContainer } from 'awilix'
import {
  publicHostRouteIds,
  publicHostRouteProblem,
  publicHostRouteToken,
  type PublicHostRouteDeclaration,
} from '../lib/public-host-routes'

/** Registers a module's host pattern; an invalid declaration fails the boot. */
export function registerPublicHostRoute(container: AwilixContainer, declaration: PublicHostRouteDeclaration): void {
  const problem = publicHostRouteProblem(declaration)
  if (problem) throw new Error(`[internal] public host route ${declaration.id}: ${problem}`)
  container.register({ [publicHostRouteToken(declaration.id)]: asValue(declaration) })
}

/** The valid declarations registered in the container (an invalid one is skipped); empty when no module declares one. */
export function registeredPublicHostRoutes(container: AwilixContainer): PublicHostRouteDeclaration[] {
  const routes: PublicHostRouteDeclaration[] = []
  for (const id of publicHostRouteIds(Object.keys(container.registrations))) {
    const value: unknown = container.resolve(publicHostRouteToken(id))
    if (publicHostRouteProblem(value) === null && (value as PublicHostRouteDeclaration).id === id) {
      routes.push(value as PublicHostRouteDeclaration)
    }
  }
  return routes
}
