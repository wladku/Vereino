import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import SessionLiftsWidget, { type SessionLiftsContext } from './widget.client'

/**
 * The "Lifts" section of a session page (parent lifts spec M-P1, M-P2, M-P3; #922) on the spot
 * `vereino:club:occurrence:member-sections` of `activities`' `/club/occurrences/[id]`.
 */
const widget: InjectionWidgetModule<SessionLiftsContext, Record<string, unknown>> = {
  metadata: {
    id: 'lifts.injection.session-lifts',
    title: 'Session lifts',
    description: 'Free seats, offers, requests and the caller’s agreed lifts of a session.',
    features: ['lifts.use'],
    priority: 100,
    enabled: true,
  },
  Widget: SessionLiftsWidget,
}

export default widget
