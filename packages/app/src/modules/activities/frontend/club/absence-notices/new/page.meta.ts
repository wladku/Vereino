import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/absence-notices/new` — a guardian, an adult member, a ward with an own account or a coach reports an absence
 * (absence notices spec J-AN01, J-AN05; #1420). `POST /api/activities/absence-notices` decides whose notice it may be.
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['activities.attendance.declare'],
  title: 'Report an absence',
  titleKey: 'activities.absenceNotices.form.title',
}

export default metadata
