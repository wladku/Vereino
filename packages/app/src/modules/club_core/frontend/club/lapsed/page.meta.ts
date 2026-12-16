import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/lapsed` — the message a user without `club_admin` of a restricted club sees instead of the club (club access
 * state spec REQ-AS04, #1529; moved from the pilot register, REQ-PR12, #1027). Signed-in users only; no feature: the
 * page middleware `club_core.access-restriction` sends everybody else to `/club`.
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  title: 'Club access paused',
  titleKey: 'club_core.access.lapsedPage.pageTitle',
}

export default metadata
