// At-rest encryption of `open_events` (open tournaments spec *Security, Privacy, and Compliance* → Encryption; #1111):
// the contact the organiser shows to entrants (name, e-mail, phone), with the club's tenant key. None has an equality
// lookup, so none carries a hash sibling, and none is sent to a search index.
import type { ModuleEncryptionMap } from '@open-mercato/shared/modules/encryption'
import { encryptedField } from '@/modules/foundation'

export const OPEN_EVENT_ENCRYPTION_ENTITY_ID = 'open_events:open_event'

const openEventFields = ['contact_name', 'contact_email', 'contact_phone'].map((field) =>
  encryptedField({ entityId: OPEN_EVENT_ENCRYPTION_ENTITY_ID, field }),
)

export const defaultEncryptionMaps: ModuleEncryptionMap[] = [
  { entityId: OPEN_EVENT_ENCRYPTION_ENTITY_ID, fields: openEventFields.map((field) => field.mapEntry) },
]

export default defaultEncryptionMaps
