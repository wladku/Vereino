import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubAttendanceLinkWidget from './widget.client'

/**
 * "Attendance" on Today's "Shortcuts" (E51, D-068; spec J-ST03, REQ-ST05; phase 2, #1706): a row of the spot
 * `vereino:club:today:more` that `people`'s Today page renders, linking staff with a report feature to
 * `/club/attendance`, the list of their groups with their attendance.
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'activities.injection.club-attendance-link',
    title: 'Today: attendance of my groups',
    description: 'The link to the attendance of the groups the caller coaches, coordinates or administers.',
    priority: 75,
    enabled: true,
  },
  Widget: ClubAttendanceLinkWidget,
}

export default widget
