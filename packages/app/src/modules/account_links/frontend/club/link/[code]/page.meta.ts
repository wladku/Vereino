import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/link/[code]` — sessionless link and club switch page (guardian account spec DD-GA05; #1139). */
export const metadata: PageMetadata = {
  requireAuth: false,
  title: 'Linked clubs',
  titleKey: 'account_links.link.pageTitle',
}

export default metadata
