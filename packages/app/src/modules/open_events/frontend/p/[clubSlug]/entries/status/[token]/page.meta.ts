import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/p/[clubSlug]/entries/status/[token]` — sessionless status of an entry (open tournaments spec P-OE4; #1112). */
export const metadata: PageMetadata = {
  requireAuth: false,
  title: 'Your entry',
  titleKey: 'open_events.public.status.pageTitle',
}

export default metadata
