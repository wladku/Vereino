import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ProfileAccountsWidget from './widget.client'

/**
 * "Accounts in other clubs" on `/club/profile` (guardian account spec J-GA05, J-GA06; phase 4, #1142), on
 * `people`'s spot `vereino:club:profile:sections`: unlink a club, or start merging an account of another club.
 */
const widget: InjectionWidgetModule<Record<string, never>, Record<string, unknown>> = {
  metadata: {
    id: 'account_links.injection.profile-accounts',
    title: 'Member profile: accounts in other clubs',
    description: 'The clubs linked to the own account: unlink one, or merge an account of another club.',
    features: ['account_links.use'],
    priority: 90,
    enabled: true,
  },
  Widget: ProfileAccountsWidget,
}

export default widget
