import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/absence-notices/[id]` — one absence notice: change it, end it ("back from today") or withdraw it (absence
 * notices spec REQ-AN05; #1420). The routes decide who may.
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['activities.attendance.declare'],
  title: 'Absence notice',
  titleKey: 'activities.absenceNotices.form.editTitle',
}

export default metadata
