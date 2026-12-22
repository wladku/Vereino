// Dashboard widget "Families joined" (family invitations after the import spec phase 2: REQ-FI04, DD-FI06, *UI and
// Interaction Contracts*; #1847): per group, how many families have joined, are invited, were not invited yet or have
// no e-mail, each row linking to the bulk invitation page with the group selected. Offered with `people.accounts.manage`
// (the club administrator, who sends the invitations); a coach or coordinator sees the counter on the phone instead.
import { lazyDashboardWidget, type DashboardWidgetModule } from '@open-mercato/shared/modules/dashboard/widgets'

const FamiliesJoinedWidget = lazyDashboardWidget<Record<string, never>>(() => import('./widget.client'))

const widget: DashboardWidgetModule<Record<string, never>> = {
  metadata: {
    id: 'people.dashboard.familiesJoined',
    title: 'Families joined',
    description: 'Per group: families joined, invited, not invited yet and without an e-mail.',
    features: ['dashboards.view', 'people.accounts.manage', 'people.invitations.share'],
    defaultSize: 'md',
    defaultEnabled: true,
    supportsRefresh: true,
  },
  Widget: FamiliesJoinedWidget,
  hydrateSettings: () => ({}),
  dehydrateSettings: () => ({}),
}

export default widget
