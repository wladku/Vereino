import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/p/[clubSlug]/events/[eventSlug]/signup` — sessionless sign-up form of an open event (open tournaments spec P-OE2; #1112). */
export const metadata: PageMetadata = {
  requireAuth: false,
  title: 'Sign-up',
  titleKey: 'open_events.public.signup.pageTitle',
}

export default metadata
