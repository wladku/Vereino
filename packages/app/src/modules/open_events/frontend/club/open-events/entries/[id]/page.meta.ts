import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/open-events/entries/[id]` — one entry, decided on the phone (open tournaments spec M-OE3, #1112). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['open_events.entries.manage'],
  title: 'Entry',
  titleKey: 'open_events.entries.detail.title',
}

export default metadata
