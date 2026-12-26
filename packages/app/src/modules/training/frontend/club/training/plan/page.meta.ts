import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/training/plan` — the season plan of a team (season plan and inspection pack spec phase 2, #2027). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['training.plan.view'],
  title: 'Season plan',
  titleKey: 'training.plan.title',
}

export default metadata
