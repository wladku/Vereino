import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubNotificationsBellWidget from './widget.client'

/**
 * The notification bell of the member header (#1665), on the spot `vereino:club:shell:header` every member frame
 * renders: the unread count of the caller's own in-app notifications and the way to `/club/notifications`.
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'communication.injection.club-notifications',
    title: 'Member header: notifications',
    description: 'The number of unread in-app notifications and the way to the list.',
    features: ['notifications.view'],
    priority: 50,
    enabled: true,
  },
  Widget: ClubNotificationsBellWidget,
}

export default widget
