import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubTodayLiftsWidget, { type ClubTodayLiftsContext } from './widget.client'

/**
 * The "Lifts" tile of `/club` (parent lifts spec M-P4, REQ-LF09; #922) on the spot `vereino:club:today:sections`: the
 * next agreed lift and the decisions waiting; hidden while lifts are off or nothing is upcoming.
 */
const widget: InjectionWidgetModule<ClubTodayLiftsContext, Record<string, unknown>> = {
  metadata: {
    id: 'lifts.injection.club-today',
    title: 'Today: lifts',
    description: 'The next agreed lift and the lift decisions waiting for the user.',
    features: ['lifts.use'],
    priority: 90,
    enabled: true,
  },
  Widget: ClubTodayLiftsWidget,
}

export default widget
