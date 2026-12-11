import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubTodayAbsencesWidget from './widget.client'

/**
 * The open absence notices of the member and their wards on `/club` — Today (absence notices spec *UI architecture*:
 * "Jan — injury, until 23.12"; #1421), on `people`'s spot `vereino:club:today:sections`. Renders only while a notice is
 * open.
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'activities.injection.club-today-absences',
    title: 'Today: reported absences',
    description: 'The open absence notices of the member and their wards.',
    features: ['activities.attendance.declare'],
    priority: 98,
    enabled: true,
  },
  Widget: ClubTodayAbsencesWidget,
}

export default widget
