import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/training/inspection` — the inspection pack of a group and month (season plan and inspection pack spec, #2026). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['training.inspection.view'],
  title: 'For an inspection',
  titleKey: 'training.inspection.title',
}

export default metadata
