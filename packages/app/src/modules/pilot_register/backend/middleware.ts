// Panel page middleware of `pilot_register` (`backend/middleware.ts`, run by the backend catch-all after the page's
// guards).
//
// `pilot_register.lapse-access` (REQ-PR12; #1027): while the operator switch `VEREINO_PILOT_LAPSE_RULE` is on, a user
// without the `club_admin` grant of a club whose lapsed pilot made it read-only is sent from every panel page to the
// message page `/club/lapsed`; the club administrator keeps the panel (read and export only). Any failure keeps the
// requested page: the API guard still refuses its reads.
import type { AwilixContainer } from 'awilix'
import type { PageRouteMiddleware } from '@open-mercato/shared/modules/middleware/page'
import { lapsedPageMiddleware } from '../services/lapse-pages'

export const middleware: PageRouteMiddleware[] = [
  {
    id: 'pilot_register.lapse-access',
    mode: 'backend',
    target: /^\/backend(\/|$)/,
    priority: 10,
    async run(context) {
      return lapsedPageMiddleware(context.pathname, context.auth, async () => {
        return (await context.ensureContainer()) as unknown as AwilixContainer
      })
    },
  },
]

export default middleware
