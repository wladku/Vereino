// Panel page middleware of `club_core` (`backend/middleware.ts`, run by the backend catch-all after the page's
// guards).
//
// `club_core.access-restriction` (club access state spec REQ-AS04; #1529; moved from the pilot register, REQ-PR12,
// #1027): while restrictions are active, a user without the `club_admin` grant of a restricted club is sent from every
// panel page to the message page `/club/lapsed`; the club administrator keeps the panel (read and export only). Any
// failure keeps the requested page: the API guard still refuses its reads.
import type { AwilixContainer } from 'awilix'
import type { PageRouteMiddleware } from '@open-mercato/shared/modules/middleware/page'
import { restrictedPageMiddleware } from '../services/access-guards'

export const middleware: PageRouteMiddleware[] = [
  {
    id: 'club_core.access-restriction',
    mode: 'backend',
    target: /^\/backend(\/|$)/,
    priority: 10,
    async run(context) {
      return restrictedPageMiddleware(context.pathname, context.auth, async () => {
        return (await context.ensureContainer()) as unknown as AwilixContainer
      })
    },
  },
]

export default middleware
