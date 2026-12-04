import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import SessionDutiesWidget, { type SessionDutiesContext } from './widget.client'

/**
 * The member "Duties" section of a session page (volunteer duty spec M-D1; #1126) on the spot
 * `vereino:club:occurrence:member-sections` of `activities`' `/club/occurrences/[id]`.
 */
const widget: InjectionWidgetModule<SessionDutiesContext, Record<string, unknown>> = {
  metadata: {
    id: 'duties.injection.session-duties',
    title: 'Session duties',
    description: 'The volunteer duty slots of a session with one-tap sign-up and withdrawal.',
    features: ['duties.use'],
    priority: 80,
    enabled: true,
  },
  Widget: SessionDutiesWidget,
}

export default widget
