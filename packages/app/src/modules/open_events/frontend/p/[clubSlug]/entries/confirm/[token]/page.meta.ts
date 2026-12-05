import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/** `/p/[clubSlug]/entries/confirm/[token]` — sessionless confirmation of an entry (open tournaments spec P-OE3; #1112). */
export const metadata: PageMetadata = {
  requireAuth: false,
  title: 'Entry confirmation',
  titleKey: 'open_events.public.confirm.pageTitle',
}

export default metadata
