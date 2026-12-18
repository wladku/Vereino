import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/p/[clubSlug]/documents/[versionId]` — sessionless public text of a club document version (REQ-PD11, Q-PD17; #1699). */
export const metadata: PageMetadata = {
  requireAuth: false,
  title: 'Club document',
  titleKey: 'club_documents.public.pageTitle',
}

export default metadata
