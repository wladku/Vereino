import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubGroupAttendanceWidget, { type ClubGroupAttendanceContext } from './widget.client'

/**
 * The link to a group's attendance statistics (E51, D-068; spec J-ST01, phase 1, #1687) on the spot
 * `vereino:club:group:actions` of `groups`' page `/club/groups/[id]`, so `groups` never imports `activities`.
 */
const widget: InjectionWidgetModule<ClubGroupAttendanceContext, Record<string, unknown>> = {
  metadata: {
    id: 'activities.injection.club-group-attendance',
    title: 'Group: attendance statistics',
    description: 'The link to the group’s attendance statistics for staff who may read them.',
    priority: 110,
    enabled: true,
  },
  Widget: ClubGroupAttendanceWidget,
}

export default widget
