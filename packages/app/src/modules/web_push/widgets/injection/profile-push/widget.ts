import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ProfilePushWidget from './widget.client'

/** "Notifications" on `/club/profile` (web push spec REQ-WP01–REQ-WP04, #1123), on `vereino:club:profile:sections`. */
const widget: InjectionWidgetModule<Record<string, never>, Record<string, unknown>> = {
  metadata: {
    id: 'web_push.injection.profile-push',
    title: 'Member profile: push notifications',
    description: 'Push on this device, categories, quiet hours and the devices of the signed-in user.',
    features: ['web_push.use'],
    priority: 100,
    enabled: true,
  },
  Widget: ProfilePushWidget,
}

export default widget
