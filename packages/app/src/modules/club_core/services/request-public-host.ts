// The host-to-path seam of the current request (#1893; rules in `lib/public-host-routes.ts`), for the app's server pages
// `/` and the frontend catch-all. Only the `Host` header counts. Not registered in DI and never loaded by the CLI or
// the workers: it reads `next/headers`.
import { headers } from 'next/headers'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { requestHost } from '../lib/club-host'
import {
  resolvePublicHostRoute,
  type PublicHostOutcome,
  type PublicHostRouteDeclaration,
} from '../lib/public-host-routes'
import { registeredPublicHostRoutes } from './public-host-routes'

/**
 * What the request's host makes of `pathname` under the declared host patterns: null when the host is a club's address,
 * the instance's own, any host of a one-club instance, or matches no declared pattern (the page goes on exactly as
 * before); otherwise the module path to render or not found. Only an `unknown` host builds a container to read the
 * declarations.
 */
export async function requestPublicHostRoute(pathname: string): Promise<PublicHostOutcome | null> {
  const hostHeader = (await headers()).get('host')
  const host = requestHost(hostHeader, process.env)
  if (host.kind !== 'unknown') return null
  let routes: PublicHostRouteDeclaration[]
  try {
    const { bootstrap } = await import('@/bootstrap')
    bootstrap()
    routes = registeredPublicHostRoutes(await createRequestContainer())
  } catch {
    // No declaration can be read: the request goes on as it would without the seam.
    return null
  }
  if (routes.length === 0) return null
  return resolvePublicHostRoute({ hostHeader, host, routes, pathname, env: process.env })
}
