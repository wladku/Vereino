import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/open-events/[clubEventId]/entries` — the entries of a club event the caller organises (open tournaments spec M-OE3, #1112). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['open_events.entries.manage'],
  title: 'Entries',
  titleKey: 'open_events.entries.list.title',
}

export default metadata
