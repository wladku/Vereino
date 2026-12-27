import type { NotificationTypeDefinition } from '@open-mercato/shared/modules/notifications/types'
import { OUTLINE_RETURNED_TEMPLATE } from './emails/templates'

/**
 * The in-app type of `training` (season plan and inspection pack spec phase 3, AF-4; #2028): an outline returned by
 * the coordinator, to its author. The stored title and body are generic keys (no topic, no note); the notice links to
 * the outline (`inAppLink`), the outline list is the fallback.
 */
export const notificationTypes: NotificationTypeDefinition[] = [
  {
    type: OUTLINE_RETURNED_TEMPLATE,
    module: 'training',
    channels: ['in_app'],
    titleKey: 'training.notifications.outlineReturned.title',
    bodyKey: 'training.notifications.outlineReturned.body',
    icon: 'clipboard-list',
    severity: 'info',
    category: 'training',
    linkHref: '/club/training/outlines',
    actions: [],
  },
]

export default notificationTypes
