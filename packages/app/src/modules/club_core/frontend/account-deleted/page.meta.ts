import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/account-deleted` — "The account was deleted", shown signed out after "Delete account" (Google Play spec; #1192). */
export const metadata: PageMetadata = {
  requireAuth: false,
  title: 'The account was deleted',
  titleKey: 'club_core.accountDeleted.title',
}

export default metadata
