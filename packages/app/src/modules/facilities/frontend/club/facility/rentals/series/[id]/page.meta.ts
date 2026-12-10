import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/facility/rentals/series/[id]` — a season series on the attendant's phone (season rentals spec REQ-SR03; #1313). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['facilities.rentals.manage'],
  title: 'Season rental',
  titleKey: 'facilities.rentalSeries.record.pageTitle',
}

export default metadata
