import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/attendance/groups/[groupId]` — a group's attendance statistics (E51, D-068; spec J-ST01, phase 1, #1687).
 * Every role that may read them reads groups (`groups.view`); the route decides which groups
 * (`activities.reports.view`, or `.view_own` for the groups the caller coaches).
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['groups.view'],
  title: 'Group attendance',
  titleKey: 'activities.attendanceStats.title',
}

export default metadata
