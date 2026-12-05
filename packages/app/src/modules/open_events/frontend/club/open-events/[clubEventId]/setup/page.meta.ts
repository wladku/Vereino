import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/open-events/[clubEventId]/setup` — the sign-up settings of a club event (open tournaments spec M-OE2, #1111). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['open_events.entries.manage'],
  title: 'Sign-up settings',
  titleKey: 'open_events.club.setup.title',
}

export default metadata
