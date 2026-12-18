import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/attendance` — the caller's groups with their attendance (E51, D-068; spec J-ST03, REQ-ST05; phase 2, #1706).
 * Every role that may read them reads groups (`groups.view`); the route decides which groups
 * (`activities.reports.view` for the administrator and coordinators, `.view_own` for a coach's own groups).
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['groups.view'],
  title: 'Attendance',
  titleKey: 'activities.attendanceStats.title',
}

export default metadata
