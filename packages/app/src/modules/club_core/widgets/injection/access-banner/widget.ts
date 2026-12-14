import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import AccessBanner from './widget.client'

/**
 * The access banner (club access state spec REQ-AS02, *UI and Interaction Contracts*; #1529; formerly the pilot
 * register's pilot banner, REQ-PR09, REQ-PR11) on the platform spot `backend:layout:top`: while the club's term is
 * deciding or has ended without a decision, or (switch on) the club is in a restriction stage, it tells the club
 * administrator (`club_core.manage`) the dates and whom to contact.
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'club_core.injection.access-banner',
    title: 'Club access banner',
    description: "Shows the end of the club's term and any restriction of its access.",
    features: ['club_core.manage'],
    priority: 110,
    enabled: true,
  },
  Widget: AccessBanner,
}

export default widget
