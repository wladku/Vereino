import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/open-events` — the club events the caller organises, with their sign-up (open tournaments spec M-OE1, #1111). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['open_events.entries.manage'],
  title: 'Open events',
  titleKey: 'open_events.club.list.title',
}

export default metadata
