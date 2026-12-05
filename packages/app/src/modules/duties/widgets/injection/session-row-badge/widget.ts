import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import DutiesRowBadgeWidget, { type DutiesRowBadgeContext } from './widget.client'

/**
 * The "Duties: N free places" badge of a staff session card (volunteer duty spec REQ-VD13; phase 3, #1128) on the spot
 * `vereino:club:sessions:row-badges` of `activities`' club calendar.
 */
const widget: InjectionWidgetModule<DutiesRowBadgeContext, Record<string, unknown>> = {
  metadata: {
    id: 'duties.injection.session-row-badge',
    title: 'Duties: free places',
    description: 'The free places of the duty slots of an upcoming session.',
    features: ['duties.manage'],
    priority: 90,
    enabled: true,
  },
  Widget: DutiesRowBadgeWidget,
}

export default widget
