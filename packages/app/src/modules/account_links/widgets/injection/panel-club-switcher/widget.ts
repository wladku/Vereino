import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import PanelClubSwitcherWidget from './widget.client'

/**
 * The club switcher in the admin panel's top bar for staff linked to several clubs (E39-S07, #1148; guardian account
 * spec J-GA02, DD-GA11, D-054): opens the other club's own `/backend` through the phase 1 switch.
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'account_links.injection.panel-club-switcher',
    title: 'Club switcher (admin panel)',
    description: 'Switch to the admin panel of another club linked to the own account.',
    features: ['account_links.use'],
    priority: 100,
    enabled: true,
  },
  Widget: PanelClubSwitcherWidget,
}

export default widget
