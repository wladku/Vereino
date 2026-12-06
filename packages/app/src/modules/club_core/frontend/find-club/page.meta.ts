import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/find-club` — the club finder on the instance's own address, the store app's start URL (Google Play spec REQ-GP02; #1191). */
export const metadata: PageMetadata = {
  requireAuth: false,
  title: 'Find your club',
  titleKey: 'club_core.finder.pageTitle',
}

export default metadata
