// `/backend/facilities/rentals/series/[id]` — a season series (season rentals spec REQ-SR03, REQ-SR04; #1243).
export const metadata = {
  requireAuth: true,
  requireFeatures: ['facilities.rentals.manage'],
  pageTitle: 'Season rental',
  pageTitleKey: 'facilities.rentalSeries.record.pageTitle',
  pageGroup: 'Facility',
  pageGroupKey: 'facilities.nav.group',
  navHidden: true,
  breadcrumb: [
    { label: 'Rentals', labelKey: 'facilities.rentals.title', href: '/backend/facilities/rentals' },
    { label: 'Season rental', labelKey: 'facilities.rentalSeries.record.pageTitle' },
  ],
}
