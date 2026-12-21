// Dashboard widget "Start of the club" (club start checklist spec *UI*, REQ-CS01, REQ-CS05, REQ-CS06; Q-CS10 approved
// on #1757, 2026-12-21; #1843): the club administrator's start steps, each with its state and the page that does it,
// folded to one line once every required step is done. Offered only with `club_core.manage`, the feature of the route.
import { lazyDashboardWidget, type DashboardWidgetModule } from '@open-mercato/shared/modules/dashboard/widgets'

const StartChecklistWidget = lazyDashboardWidget<Record<string, never>>(() => import('./widget.client'))

const widget: DashboardWidgetModule<Record<string, never>> = {
  metadata: {
    id: 'club_core.dashboard.startChecklist',
    title: 'Start of the club',
    description: 'The first steps of a new club, each with its state and a link to its page.',
    features: ['dashboards.view', 'club_core.manage'],
    defaultSize: 'lg',
    defaultEnabled: true,
    supportsRefresh: true,
  },
  Widget: StartChecklistWidget,
  hydrateSettings: () => ({}),
  dehydrateSettings: () => ({}),
}

export default widget
