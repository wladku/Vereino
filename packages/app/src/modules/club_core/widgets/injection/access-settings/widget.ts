import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import AccessSettingsSection from './widget.client'

/**
 * The club settings' read-only access section (club access state spec REQ-AS02; #1529; formerly the pilot register's
 * "Pilot" section, REQ-PR10) on the spot `club_core:settings:after-form`: the term end, the first paid month, the
 * price guarantee, the contact and (switch on) the restriction stage, for the club administrator (`club_core.manage`).
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'club_core.injection.access-settings',
    title: 'Club access in the club settings',
    description: "Shows the end of the club's term and its first paid month.",
    features: ['club_core.manage'],
    priority: 100,
    enabled: true,
  },
  Widget: AccessSettingsSection,
}

export default widget
