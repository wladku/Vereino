import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/duties/templates` — a coordinator's duty templates (volunteer duty spec S-D3, REQ-VD09; phase 2, #1127). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['duties.coordinate'],
  title: 'Duty templates',
  titleKey: 'duties.templates.title',
}

export default metadata
