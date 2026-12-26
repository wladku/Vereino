import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/training/plan/overview` — the coordinator overview of the season plans (#2027). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['training.plan.view'],
  title: 'Plan overview',
  titleKey: 'training.plan.overview.title',
}

export default metadata
