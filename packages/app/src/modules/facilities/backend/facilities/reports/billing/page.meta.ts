// `/backend/facilities/reports/billing` (season rentals spec REQ-SR07, J-SR03, the billing list row of *UI*; #1244).
// The "Billing list" tab of B-28 "Municipality report": reached through the tabs on `/backend/facilities/reports/owner`,
// so it has no sidebar entry of its own; the title and breadcrumb name the page.
export const metadata = {
  requireAuth: true,
  requireFeatures: ['facilities.reports.view'],
  pageTitle: 'Municipality report',
  pageTitleKey: 'facilities.reports.owner.title',
  pageGroup: 'Facility',
  pageGroupKey: 'facilities.nav.group',
  pageOrder: 72,
  icon: 'receipt',
  navHidden: true,
  breadcrumb: [
    {
      label: 'Municipality report',
      labelKey: 'facilities.reports.owner.title',
      href: '/backend/facilities/reports/owner',
    },
  ],
}
