import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/documents/versions/[id]/print` — a published version on A4 with blank name, date and signature lines
 * (participation declarations spec REQ-PD14; #1697). Phase 2 (#1698) opens it to every member role: the route decides
 * by grants (the club administrator and the treasurer every version, the section coordinator those of their sections)
 * and answers 404 to anyone else, which the page shows as its not-found state.
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['club_documents.confirm'],
  title: 'Document version — print',
  titleKey: 'club_documents.print.version.pageTitle',
}

export default metadata
