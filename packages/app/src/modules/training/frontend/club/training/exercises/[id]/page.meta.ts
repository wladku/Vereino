import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/training/exercises/[id]` — one exercise, read or edited on the phone (exercise library spec *UI*, #1690). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['training.outlines.write'],
  title: 'Exercise',
  titleKey: 'training.exercises.one',
}

export default metadata
