import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/training/library/exercises/[ref]` — one library exercise (exercise library spec phase 3, J-EX05; #1690). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['training.library.use'],
  title: 'Library exercise',
  titleKey: 'training.exercises.library.pageTitle',
}

export default metadata
