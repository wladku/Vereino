import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/duties` — the member's duties and the slots looking for volunteers (volunteer duty spec M-D2, REQ-VD10;
 * phase 2, #1127). The page reads the club switch itself and says so while duties are off.
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['duties.use'],
  title: 'Duties',
  titleKey: 'duties.my.title',
}

export default metadata
