import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubOwnAttendanceWidget from './widget.client'

/** The member's own attendance statistics on the profile page (attendance statistics spec REQ-ST07; #1707). */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'activities.injection.club-own-attendance',
    title: 'Member pages: own attendance',
    description: 'The member’s own attendance this month, last month and this season, and the sessions missed.',
    features: ['activities.attendance.declare'],
    priority: 140,
    enabled: true,
  },
  Widget: ClubOwnAttendanceWidget,
}

export default widget
