import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubWardAbsencesWidget, { type ClubWardAbsencesContext } from './widget.client'

/** A ward's absence notices on the ward page (absence notices spec REQ-AN01; #1420). */
const widget: InjectionWidgetModule<ClubWardAbsencesContext, Record<string, unknown>> = {
  metadata: {
    id: 'activities.injection.club-ward-absences',
    title: 'Member pages: absences of a ward',
    description: 'The ward’s absence notices and “Report an absence”.',
    features: ['activities.attendance.declare'],
    priority: 200,
    enabled: true,
  },
  Widget: ClubWardAbsencesWidget,
}

export default widget
