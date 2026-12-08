// `/backend/facilities/rentals/series/create` — "New season rental" (season rentals spec REQ-SR01; #1243).
export const metadata = {
  requireAuth: true,
  requireFeatures: ['facilities.rentals.manage'],
  pageTitle: 'New season rental',
  pageTitleKey: 'facilities.rentalSeries.create.title',
  pageGroup: 'Facility',
  pageGroupKey: 'facilities.nav.group',
  navHidden: true,
  breadcrumb: [
    { label: 'Rentals', labelKey: 'facilities.rentals.title', href: '/backend/facilities/rentals' },
    { label: 'New season rental', labelKey: 'facilities.rentalSeries.create.title' },
  ],
}
