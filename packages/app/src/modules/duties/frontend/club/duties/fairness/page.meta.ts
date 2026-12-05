import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/duties/fairness` — the coordinator's duties per family this season (volunteer duty spec S-D4, REQ-VD15; phase 4,
 * #1129).
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['duties.coordinate'],
  title: 'Duty fairness',
  titleKey: 'duties.fairness.title',
}

export default metadata
