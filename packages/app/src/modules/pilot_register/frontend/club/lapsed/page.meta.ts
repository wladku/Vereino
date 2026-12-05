import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/lapsed` — the message a user without `club_admin` of a club made read-only by its lapsed pilot sees instead of
 * the club (pilot register spec *UI* → message page, REQ-PR12; #1027). Signed-in users only; no feature: the page
 * middleware sends everybody else to `/club`.
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  title: 'Club access paused',
  titleKey: 'pilot_register.lapsedPage.pageTitle',
}

export default metadata
