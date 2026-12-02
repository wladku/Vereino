import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import PilotSettingsSection from './widget.client'

/**
 * The club settings' read-only "Pilot" section (pilot register spec REQ-PR10; #995) on the spot
 * `club_core:settings:after-form` that the club settings page renders: the end of the free pilot, the first paid month,
 * the price guarantee and the operator's contact, for the club administrator (`club_core.manage`).
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'pilot_register.injection.pilot-settings',
    title: 'Pilot dates in the club settings',
    description: "Shows the end of the club's free pilot and its first paid month.",
    features: ['club_core.manage'],
    priority: 100,
    enabled: true,
  },
  Widget: PilotSettingsSection,
}

export default widget
