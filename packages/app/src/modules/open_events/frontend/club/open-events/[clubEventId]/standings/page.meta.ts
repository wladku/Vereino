import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/open-events/[clubEventId]/standings` — the final standings of the team categories (open tournaments spec M-OE6, #1114). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['open_events.entries.manage'],
  title: 'Final standings',
  titleKey: 'open_events.standings.title',
}

export default metadata
