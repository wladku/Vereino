// At-rest encryption of `duties` (volunteer duty spec *Data Models*: free text goes into the module's encryption map;
// #1126): the notes of a slot, with the club's tenant key. No equality lookup, no hash sibling, no search index.
import type { ModuleEncryptionMap } from '@open-mercato/shared/modules/encryption'
import { encryptedField } from '@/modules/foundation'

export const SLOT_ENCRYPTION_ENTITY_ID = 'duties:duty_slot'

const slotFields = ['notes'].map((field) => encryptedField({ entityId: SLOT_ENCRYPTION_ENTITY_ID, field }))

export const defaultEncryptionMaps: ModuleEncryptionMap[] = [
  { entityId: SLOT_ENCRYPTION_ENTITY_ID, fields: slotFields.map((field) => field.mapEntry) },
]

export default defaultEncryptionMaps
