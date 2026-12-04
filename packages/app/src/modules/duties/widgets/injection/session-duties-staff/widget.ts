import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import SessionDutiesStaffWidget, { type SessionDutiesStaffContext } from './widget.client'

/**
 * The staff "Duties" section of a session page (volunteer duty spec S-D1; #1126) on the spot
 * `vereino:club:occurrence:sections` of `activities`' `/club/occurrences/[id]`.
 */
const widget: InjectionWidgetModule<SessionDutiesStaffContext, Record<string, unknown>> = {
  metadata: {
    id: 'duties.injection.session-duties-staff',
    title: 'Session duties (staff)',
    description: 'Add, edit and cancel the duty slots of a session; release volunteers and see their phones.',
    features: ['duties.manage'],
    priority: 80,
    enabled: true,
  },
  Widget: SessionDutiesStaffWidget,
}

export default widget
