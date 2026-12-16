import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/notifications` — the member's own in-app notifications on the phone (#1665). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['notifications.view'],
  title: 'Notifications',
  titleKey: 'communication.notifications.title',
}

export default metadata
