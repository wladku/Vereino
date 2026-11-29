import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import SessionRowBadgeWidget, { type SessionRowBadgeContext } from './widget.client'

/**
 * The "Without a lift: N" badge of a staff session card (parent lifts spec REQ-LF15; #923) on the spot
 * `vereino:club:sessions:row-badges` of `activities`' club calendar.
 */
const widget: InjectionWidgetModule<SessionRowBadgeContext, Record<string, unknown>> = {
  metadata: {
    id: 'lifts.injection.session-row-badge',
    title: 'Without a lift',
    description: 'The number of present children without a lift on an upcoming session.',
    features: ['lifts.transport.view'],
    priority: 100,
    enabled: true,
  },
  Widget: SessionRowBadgeWidget,
}

export default widget
