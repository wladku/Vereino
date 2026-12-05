import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/duties/open` — the unfilled duties of the coming 14 days for the coach and the coordinator (volunteer duty spec
 * S-D2, REQ-VD13; phase 3, #1128).
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['duties.manage'],
  title: 'Unfilled duties',
  titleKey: 'duties.open.title',
}

export default metadata
