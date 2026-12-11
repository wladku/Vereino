import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubGroupAbsencesWidget, { type ClubGroupAbsencesContext } from './widget.client'

/**
 * The link to a group's open absence notices (absence notices spec J-AN03, REQ-AN07; #1421) on the spot
 * `vereino:club:group:actions` of `groups`' page `/club/groups/[id]`, so `groups` never imports `activities`.
 */
const widget: InjectionWidgetModule<ClubGroupAbsencesContext, Record<string, unknown>> = {
  metadata: {
    id: 'activities.injection.club-group-absences',
    title: 'Group: absences',
    description: 'The number of open absence notices of the group and the link to their list.',
    features: ['activities.coach'],
    priority: 120,
    enabled: true,
  },
  Widget: ClubGroupAbsencesWidget,
}

export default widget
