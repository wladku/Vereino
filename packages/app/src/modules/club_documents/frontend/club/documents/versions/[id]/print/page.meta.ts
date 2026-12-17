import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/documents/versions/[id]/print` — a published version on A4 with blank name, date and signature lines
 * (participation declarations spec REQ-PD14; #1697). Phase 1: the club administrator only, as its route.
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['club_documents.manage'],
  title: 'Document version — print',
  titleKey: 'club_documents.print.version.pageTitle',
}

export default metadata
