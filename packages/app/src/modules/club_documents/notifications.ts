import type { NotificationTypeDefinition } from '@open-mercato/shared/modules/notifications/types'
import { CONFIRMATION_REQUESTED_TEMPLATE } from './emails/templates'

/**
 * The in-app type of `club_documents` (participation declarations spec *Events, Jobs, Notifications*; #1697), sent with
 * the e-mail of the same id. The stored title and body are generic keys: they name no child and no document; the
 * notice links to the document page (`inAppLink`), `/club/documents` is the fallback.
 */
export const notificationTypes: NotificationTypeDefinition[] = [
  {
    type: CONFIRMATION_REQUESTED_TEMPLATE,
    module: 'club_documents',
    channels: ['in_app'],
    titleKey: 'club_documents.notifications.confirmation_requested.title',
    bodyKey: 'club_documents.notifications.confirmation_requested.body',
    icon: 'file-signature',
    severity: 'info',
    category: 'club_documents',
    linkHref: '/club/documents',
    actions: [],
  },
]

export default notificationTypes
