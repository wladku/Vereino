// The page side of the lapse guard (REQ-PR12; #1027), shared by the member-app and panel middleware: a redirect to the
// message page for a user without `club_admin` of a restricted club, or to `/club` for anybody else on the message page.
// Inert with the switch off (only the message page itself is sent to `/club`). A failure keeps the page.
import type { AwilixContainer } from 'awilix'
import type { AuthContext } from '@open-mercato/shared/lib/auth/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { CONTINUE_PAGE_MIDDLEWARE, type PageMiddlewareResult } from '@open-mercato/shared/modules/middleware/page'
import { lapsedPageRedirect } from './lapse'

const logger = createLogger('pilot_register').child({ component: 'lapse-pages' })

export async function lapsedPageMiddleware(
  pathname: string,
  auth: AuthContext,
  container: () => Promise<AwilixContainer>,
): Promise<PageMiddlewareResult> {
  if (!auth?.sub) return CONTINUE_PAGE_MIDDLEWARE
  try {
    const location = await lapsedPageRedirect({ auth, pathname, container: await container() })
    return location && location !== pathname ? { action: 'redirect', location } : CONTINUE_PAGE_MIDDLEWARE
  } catch (error: unknown) {
    logger.warn('Pilot lapse page check skipped; the page stays', { pathname, err: error })
    return CONTINUE_PAGE_MIDDLEWARE
  }
}
