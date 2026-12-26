import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/training/review` — the coordinator's review list of outlines (#2028). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['training.outlines.review'],
  title: 'Outlines to review',
  titleKey: 'training.review.listTitle',
}

export default metadata
