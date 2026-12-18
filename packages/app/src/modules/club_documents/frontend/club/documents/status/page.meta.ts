import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/documents/status?groupId=` — who in one group has confirmed the club documents, on the phone; the coordinator
 * reminds and records paper confirmations, the coach reads (participation declarations spec J-PD04, REQ-PD06, REQ-PD07,
 * REQ-PD09; phase 2, #1698). The route decides the group by grants and answers 404 outside the caller's reach.
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['club_documents.status'],
  title: 'Group documents',
  titleKey: 'club_documents.staff.status.title',
}

export default metadata
