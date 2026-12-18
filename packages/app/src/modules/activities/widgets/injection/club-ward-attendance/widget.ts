import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubWardAttendanceWidget, { type ClubWardAttendanceContext } from './widget.client'

/** A ward's attendance statistics on the ward page (attendance statistics spec REQ-ST06; #1707). */
const widget: InjectionWidgetModule<ClubWardAttendanceContext, Record<string, unknown>> = {
  metadata: {
    id: 'activities.injection.club-ward-attendance',
    title: 'Member pages: attendance of a ward',
    description: 'The ward’s attendance this month, last month and this season, and the sessions missed this month.',
    features: ['activities.attendance.declare'],
    priority: 190,
    enabled: true,
  },
  Widget: ClubWardAttendanceWidget,
}

export default widget
