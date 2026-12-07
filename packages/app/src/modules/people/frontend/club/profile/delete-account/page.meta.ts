import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/club/profile/delete-account` — delete one's own login in this club (Google Play spec REQ-GP06; #1192). */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['people.self'],
  title: 'Delete account',
  titleKey: 'people.club.deleteAccount.title',
}

export default metadata
