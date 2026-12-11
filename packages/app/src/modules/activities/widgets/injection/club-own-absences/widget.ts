import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubOwnAbsencesWidget from './widget.client'

/** The member's own absence notices on the profile page (absence notices spec REQ-AN02; #1420). */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'activities.injection.club-own-absences',
    title: 'Member pages: own absences',
    description: 'The member’s own absence notices and “Report an absence”.',
    features: ['activities.attendance.declare'],
    priority: 150,
    enabled: true,
  },
  Widget: ClubOwnAbsencesWidget,
}

export default widget
