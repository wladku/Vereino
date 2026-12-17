import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/training/exercises` — the coach's own and the club's exercises (exercise library spec *UI*, #1690). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['training.outlines.write'],
  title: 'Exercises',
  titleKey: 'training.exercises.title',
}

export default metadata
