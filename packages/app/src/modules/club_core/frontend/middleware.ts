// Member-app page middleware of `club_core` (`frontend/middleware.ts`, run by the frontend catch-all after the
// page's guards).
//
// `club_core.access-restriction` (club access state spec REQ-AS04; #1529; moved from the pilot register, REQ-PR12,
// #1027): while restrictions are active, a user without the `club_admin` grant of a restricted club opens the message
// page `/club/lapsed` instead of any `/club` page, except the pages of the data-subject rights; anybody else who opens
// the message page goes to `/club`. Any failure keeps the requested page: the API guard still refuses its reads.
import type { AwilixContainer } from 'awilix'
import type { PageRouteMiddleware } from '@open-mercato/shared/modules/middleware/page'
import { restrictedPageMiddleware } from '../services/access-guards'

export const middleware: PageRouteMiddleware[] = [
  {
    id: 'club_core.access-restriction',
    mode: 'frontend',
    target: /^\/club(\/|$)/,
    priority: 10,
    async run(context) {
      return restrictedPageMiddleware(context.pathname, context.auth, async () => {
        return (await context.ensureContainer()) as unknown as AwilixContainer
      })
    },
  },
]

export default middleware
