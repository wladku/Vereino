import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/documents/confirmations/[id]/print` — a confirmation on A4 (participation declarations spec REQ-PD08; #1697).
 * The route answers the adult subject, a guardian and the club administrator (who holds `club_documents.*`).
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['club_documents.confirm'],
  title: 'Document confirmation — print',
  titleKey: 'club_documents.print.confirmation.pageTitle',
}

export default metadata
