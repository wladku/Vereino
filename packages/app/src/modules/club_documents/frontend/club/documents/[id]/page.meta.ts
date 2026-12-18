import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/documents/[id]` — read a club document and confirm it (participation declarations spec REQ-PD03–PD05; #1697). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['club_documents.confirm'],
  title: 'Club document',
  titleKey: 'club_documents.member.detail.pageTitle',
}

export default metadata
