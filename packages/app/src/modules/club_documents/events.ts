import { createModuleEvents } from '@open-mercato/shared/modules/events'

/**
 * Events of `club_documents` (participation declarations spec *API* and *Events*; #1697): payloads carry ids and flags
 * only, never a title, a text or a name (S4.6).
 */
const events = [
  { id: 'club_documents.document.created', label: 'Club document created', entity: 'document', category: 'custom' },
  { id: 'club_documents.document.updated', label: 'Club document updated', entity: 'document', category: 'custom' },
  { id: 'club_documents.document.archived', label: 'Club document archived', entity: 'document', category: 'custom' },
  { id: 'club_documents.document.restored', label: 'Club document restored', entity: 'document', category: 'custom' },
  {
    id: 'club_documents.version.published',
    label: 'Club document version published',
    entity: 'version',
    category: 'custom',
  },
  {
    id: 'club_documents.confirmation.recorded',
    label: 'Club document confirmation recorded',
    entity: 'confirmation',
    category: 'custom',
  },
] as const

export const eventsConfig = createModuleEvents({ moduleId: 'club_documents', events })

/** Type-safe emitter for `club_documents` events. */
export const emitClubDocumentsEvent = eventsConfig.emit

export type ClubDocumentsEventId = (typeof events)[number]['id']

export default eventsConfig
