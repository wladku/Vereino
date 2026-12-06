import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/open-events/[clubEventId]/check-in` — the check-in on the day, on the phone (open tournaments spec M-OE4, #1114). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['open_events.entries.manage'],
  title: 'Check-in',
  titleKey: 'open_events.checkIn.title',
}

export default metadata
