import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/documents` — the club documents for me and my wards: awaiting, confirmed, archived (participation declarations
 * spec *UI*, REQ-PD03; #1697).
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['club_documents.confirm'],
  title: 'Club documents',
  titleKey: 'club_documents.member.list.title',
}

export default metadata
