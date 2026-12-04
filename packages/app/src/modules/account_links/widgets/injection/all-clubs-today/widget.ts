import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import AllClubsTodayWidget from './widget.client'

/**
 * The "Other clubs" tile of `/club` — Today, for a linked account only (guardian account spec *UI architecture*,
 * J-GA04; #1141): the things to do in the person's other clubs and the way to "All clubs".
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'account_links.injection.all-clubs-today',
    title: 'Today: other clubs',
    description: 'What needs action in the other clubs linked to the own account.',
    features: ['account_links.use'],
    priority: 95,
    enabled: true,
  },
  Widget: AllClubsTodayWidget,
}

export default widget
