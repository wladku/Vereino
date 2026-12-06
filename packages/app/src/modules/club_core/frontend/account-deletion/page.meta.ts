import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/account-deletion` — how to delete a Vereino account, public (Google Play spec REQ-GP07; #1191). */
export const metadata: PageMetadata = {
  requireAuth: false,
  title: 'Deleting your account in the Vereino app',
  titleKey: 'club_core.accountDeletion.pageTitle',
}

export default metadata
