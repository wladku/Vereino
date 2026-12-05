// At-rest encryption of `duties` (volunteer duty spec *Data Models*: free text goes into the module's encryption map;
// #1126): the notes of a slot and the items of a template (phase 2, #1127; their notes may name people), with the
// club's tenant key. No equality lookup, no hash sibling, no search index.
import type { ModuleEncryptionMap } from '@open-mercato/shared/modules/encryption'
import { encryptedField } from '@/modules/foundation'

export const SLOT_ENCRYPTION_ENTITY_ID = 'duties:duty_slot'

export const TEMPLATE_ENCRYPTION_ENTITY_ID = 'duties:duty_template'

const slotFields = ['notes'].map((field) => encryptedField({ entityId: SLOT_ENCRYPTION_ENTITY_ID, field }))
const templateFields = ['items'].map((field) => encryptedField({ entityId: TEMPLATE_ENCRYPTION_ENTITY_ID, field }))

export const defaultEncryptionMaps: ModuleEncryptionMap[] = [
  { entityId: SLOT_ENCRYPTION_ENTITY_ID, fields: slotFields.map((field) => field.mapEntry) },
  { entityId: TEMPLATE_ENCRYPTION_ENTITY_ID, fields: templateFields.map((field) => field.mapEntry) },
]

export default defaultEncryptionMaps
