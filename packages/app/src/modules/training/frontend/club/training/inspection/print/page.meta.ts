import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/training/inspection/print` — the inspection pack printed to PDF (season plan and inspection pack spec, #2026). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['training.inspection.view'],
  title: 'For an inspection — print',
  titleKey: 'training.inspection.printTitle',
}

export default metadata
