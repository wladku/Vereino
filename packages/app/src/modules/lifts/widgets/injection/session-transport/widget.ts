import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import SessionTransportWidget, { type SessionTransportContext } from './widget.client'

/**
 * The "Transport" section of a session page for its staff (parent lifts spec M-P5, REQ-LF14; #923) on the spot
 * `vereino:club:occurrence:sections` of `activities`' `/club/occurrences/[id]`.
 */
const widget: InjectionWidgetModule<SessionTransportContext, Record<string, unknown>> = {
  metadata: {
    id: 'lifts.injection.session-transport',
    title: 'Session transport',
    description: 'Cars with their passengers, present children without a lift and open requests of a session.',
    features: ['lifts.transport.view'],
    priority: 90,
    enabled: true,
  },
  Widget: SessionTransportWidget,
}

export default widget
