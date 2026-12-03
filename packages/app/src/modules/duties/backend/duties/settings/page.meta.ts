// `/backend/duties/settings` — the volunteer duties switch and the withdrawal cut-off (volunteer duty spec B-D1,
// REQ-VD01; #1126), under panel → Club → Duties.
export const metadata = {
  requireAuth: true,
  requireFeatures: ['duties.settings.manage'],
  pageTitle: 'Duties',
  pageTitleKey: 'duties.nav.settings',
  pageGroup: 'Club',
  pageGroupKey: 'club_core.nav.group',
  pageOrder: 55,
  icon: 'clipboard-list',
  breadcrumb: [{ label: 'Volunteer duties', labelKey: 'duties.settings.title' }],
}
