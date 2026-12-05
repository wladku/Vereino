import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import TodayPushWidget from './widget.client'

/** The one-time push offer on `/club` — Today (web push spec REQ-WP01, #1124), on `vereino:club:today:sections`. */
const widget: InjectionWidgetModule<Record<string, never>, Record<string, unknown>> = {
  metadata: {
    id: 'web_push.injection.today-push',
    title: 'Today: push offer',
    description: 'Offers push notifications once in the installed app; "Not now" hides it for 30 days.',
    features: ['web_push.use'],
    priority: 120,
    enabled: true,
  },
  Widget: TodayPushWidget,
}

export default widget
