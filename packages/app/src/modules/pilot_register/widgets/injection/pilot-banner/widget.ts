import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import PilotBanner from './widget.client'

/**
 * The pilot banner (pilot register spec REQ-PR09, REQ-PR11, *UI and Interaction Contracts*; #995) on the platform spot
 * `backend:layout:top`: while the club's free pilot is deciding or has ended without a decision, it tells the club
 * administrator (`club_core.manage`) the end date and whom to contact. Nothing is restricted (DD-PR09).
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'pilot_register.injection.pilot-banner',
    title: 'Pilot end banner',
    description: "Shows the end of the club's free pilot while the club is deciding.",
    features: ['club_core.manage'],
    priority: 110,
    enabled: true,
  },
  Widget: PilotBanner,
}

export default widget
