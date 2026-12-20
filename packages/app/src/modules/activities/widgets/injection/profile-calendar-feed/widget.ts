import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ProfileCalendarFeedWidget from './widget.client'

/**
 * "Calendar on your phone" on `/club/profile` (calendar subscription feed spec *UI*, REQ-CF01, REQ-CF06; #1827), on
 * `vereino:club:profile:sections`. Its one read answers every member (`people.self`) and hides itself while the switch
 * is off, so the widget never makes a call the caller would be refused.
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'activities.injection.profile-calendar-feed',
    title: 'Member pages: calendar on your phone',
    description: 'The member’s own calendar subscription feed: turn on, add to a calendar, reissue and turn off.',
    features: ['people.self'],
    priority: 95,
    enabled: true,
  },
  Widget: ProfileCalendarFeedWidget,
}

export default widget
