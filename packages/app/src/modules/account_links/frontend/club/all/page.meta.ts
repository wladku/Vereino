import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/all` — "All clubs" of a linked account (guardian account spec J-GA04, REQ-GA04; #1141). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['account_links.use'],
  title: 'All clubs',
  titleKey: 'account_links.all.pageTitle',
}

export default metadata
