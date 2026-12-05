import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ProfileClubsWidget from './widget.client'

/** "Accounts in other clubs" on `/club/profile` (guardian account spec J-GA03, BR-GA8; #1140). */
const widget: InjectionWidgetModule<Record<string, never>, Record<string, unknown>> = {
  metadata: {
    id: 'account_links.injection.profile-clubs',
    title: 'Member profile: accounts in other clubs',
    description: 'The other clubs linked to the own account and whether each has the same password.',
    features: ['account_links.use'],
    priority: 90,
    enabled: true,
  },
  Widget: ProfileClubsWidget,
}

export default widget
