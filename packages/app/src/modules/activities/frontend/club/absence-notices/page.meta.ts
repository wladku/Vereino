import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/absence-notices?groupId=…` — the open absence notices of a group, injuries first, for its coach, the
 * section's coordinator and the club administrator (absence notices spec J-AN03, REQ-AN07; #1421).
 * `GET /api/activities/absence-notices?groupId=&open=true` checks the group grant.
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['activities.coach'],
  title: 'Absences',
  titleKey: 'activities.absenceNotices.group.title',
}

export default metadata
