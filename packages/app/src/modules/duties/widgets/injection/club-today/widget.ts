import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubTodayDutiesWidget, { type ClubTodayDutiesContext } from './widget.client'

/**
 * The "Duties" tile of `/club` (volunteer duty spec M-D3, REQ-VD10; #1127) on the spot `vereino:club:today:sections`:
 * the next duty and how many slots look for volunteers; hidden while duties are off or nothing is to show.
 */
const widget: InjectionWidgetModule<ClubTodayDutiesContext, Record<string, unknown>> = {
  metadata: {
    id: 'duties.injection.club-today',
    title: 'Today: duties',
    description: 'The next volunteer duty and the slots looking for volunteers.',
    features: ['duties.use'],
    priority: 85,
    enabled: true,
  },
  Widget: ClubTodayDutiesWidget,
}

export default widget
