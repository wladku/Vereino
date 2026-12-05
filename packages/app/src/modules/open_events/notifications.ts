import type { NotificationTypeDefinition } from '@open-mercato/shared/modules/notifications/types'

/**
 * Notification types of `open_events` (open tournaments spec *Events, Jobs, Notifications*; #1112). The organisers of an
 * event (BR-OE5) are told in the app of a confirmed entry, a freed place in a category with a waiting list, an entry
 * the entrant withdrew and a paid fee of a closed entry (#1113). No stored body names a person or a child: the event, the category and, for a team, the team
 * name; "first on the waiting list" is shown only on the list the notice links to. The entrant's e-mails go to a bare
 * address, so their declared type (`open_events.entrant_update`) never has an in-app delivery.
 */
export const notificationTypes: NotificationTypeDefinition[] = [
  {
    type: 'open_events.entry_new',
    module: 'open_events',
    channels: ['in_app'],
    titleKey: 'open_events.notifications.entryNew.title',
    bodyKey: 'open_events.notifications.entryNew.body',
    icon: 'user-plus',
    severity: 'info',
    category: 'open_events',
    linkHref: '/club/open-events',
    actions: [],
  },
  {
    type: 'open_events.place_freed',
    module: 'open_events',
    channels: ['in_app'],
    titleKey: 'open_events.notifications.placeFreed.title',
    bodyKey: 'open_events.notifications.placeFreed.body',
    icon: 'user-plus',
    severity: 'info',
    category: 'open_events',
    linkHref: '/club/open-events',
    actions: [],
  },
  {
    type: 'open_events.entry_withdrawn',
    module: 'open_events',
    channels: ['in_app'],
    titleKey: 'open_events.notifications.entryWithdrawn.title',
    bodyKey: 'open_events.notifications.entryWithdrawn.body',
    icon: 'user-minus',
    severity: 'info',
    category: 'open_events',
    linkHref: '/club/open-events',
    actions: [],
  },
  {
    // DD-OE09 (#1113): a closed entry (withdrawn, event cancelled) whose fee was paid; the charge stays in `payments`
    // and a refund follows the club's own rule through the treasurer. The body names the event and the category only.
    type: 'open_events.paid_fee_after_cancel',
    module: 'open_events',
    channels: ['in_app'],
    titleKey: 'open_events.notifications.paidFeeAfterCancel.title',
    bodyKey: 'open_events.notifications.paidFeeAfterCancel.body',
    icon: 'wallet',
    severity: 'warning',
    category: 'open_events',
    linkHref: '/club/open-events',
    actions: [],
  },
  {
    type: 'open_events.entrant_update',
    module: 'open_events',
    channels: ['in_app'],
    titleKey: 'open_events.notifications.entrantUpdate.title',
    bodyKey: 'open_events.notifications.entrantUpdate.body',
    icon: 'mail',
    severity: 'info',
    category: 'open_events',
    actions: [],
  },
]

export default notificationTypes
