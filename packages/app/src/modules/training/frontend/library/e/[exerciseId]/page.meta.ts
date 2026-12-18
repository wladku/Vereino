import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/library/e/[exerciseId]` — an exercise shared with the public (exercise library spec phase 3; #1690). Sessionless,
 * on the platform host; `noindex` until the lawyer's items are answered (Q-O03, ⚠ L-EX1).
 */
export const metadata: PageMetadata = {
  requireAuth: false,
  title: 'Training exercise',
  titleKey: 'training.public.exercisePageTitle',
}

export default metadata
