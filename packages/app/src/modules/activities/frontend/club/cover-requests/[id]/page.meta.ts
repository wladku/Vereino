import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/cover-requests/[id]` — one coach-to-coach cover request: take it, confirm or decline it, or withdraw it
 * (coach substitutions spec phase 1; #1581). The routes decide who may.
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['activities.coach'],
  title: 'Cover request',
  titleKey: 'activities.cover.page.metaTitle',
}

export default metadata
