// At-rest encryption of `open_events` (open tournaments spec *Security, Privacy, and Compliance* → Encryption; #1111):
// the contact the organiser shows to entrants (name, e-mail, phone), with the club's tenant key. None has an equality
// lookup, so none carries a hash sibling, and none is sent to a search index.
import type { ModuleEncryptionMap } from '@open-mercato/shared/modules/encryption'
import { encryptedField } from '@/modules/foundation'

export const OPEN_EVENT_ENCRYPTION_ENTITY_ID = 'open_events:open_event'

const openEventFields = ['contact_name', 'contact_email', 'contact_phone'].map((field) =>
  encryptedField({ entityId: OPEN_EVENT_ENCRYPTION_ENTITY_ID, field }),
)

/**
 * The entrant (the team's contact person or the child's guardian), the child's names and club, the note and the reject
 * reason of an entry (phase 2, #1112; DD-OE06). `team_name` and `club_name` stay plain: they are published (REQ-OE14).
 * The duplicate and data-subject keys are keyed hashes the module computes itself, so no field carries a hash sibling.
 */
export const ENTRY_ENCRYPTION_ENTITY_ID = 'open_events:open_event_entry'

const entryFields = [
  'contact_first_name',
  'contact_last_name',
  'contact_email',
  'contact_phone',
  'child_first_name',
  'child_last_name',
  'child_club_name',
  'note',
  'decision_reason',
].map((field) => encryptedField({ entityId: ENTRY_ENCRYPTION_ENTITY_ID, field }))

export const defaultEncryptionMaps: ModuleEncryptionMap[] = [
  { entityId: OPEN_EVENT_ENCRYPTION_ENTITY_ID, fields: openEventFields.map((field) => field.mapEntry) },
  { entityId: ENTRY_ENCRYPTION_ENTITY_ID, fields: entryFields.map((field) => field.mapEntry) },
]

export default defaultEncryptionMaps
