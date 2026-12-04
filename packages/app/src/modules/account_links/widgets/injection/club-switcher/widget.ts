import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubSwitcherWidget from './widget.client'

/** The club switcher of linked accounts on the member header (guardian account spec J-GA02, DD-GA11; #1139). */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'account_links.injection.club-switcher',
    title: 'Club switcher',
    description: 'Switch to another club linked to the own account.',
    features: ['account_links.use'],
    priority: 100,
    enabled: true,
  },
  Widget: ClubSwitcherWidget,
}

export default widget
