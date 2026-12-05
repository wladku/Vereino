import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/open-events/[clubEventId]/start-list/print` — the start list on A4, saved as PDF by the browser (open tournaments spec M-OE5, #1114). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['open_events.entries.manage'],
  title: 'Start list',
  titleKey: 'open_events.startList.title',
}

export default metadata
