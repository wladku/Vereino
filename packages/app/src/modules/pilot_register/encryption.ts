// At-rest encryption of `pilot_register` (pilot register spec *Data Models*, *Sensitive data*; #993): the operator's
// note may name people, so it is encrypted with the operator tenant's key. No equality lookup, no search index.
import type { ModuleEncryptionMap } from '@open-mercato/shared/modules/encryption'
import { encryptedField } from '@/modules/foundation'

export const PILOT_ENCRYPTION_ENTITY_ID = 'pilot_register:pilot_record'

const noteField = encryptedField({ entityId: PILOT_ENCRYPTION_ENTITY_ID, field: 'note' })

export const defaultEncryptionMaps: ModuleEncryptionMap[] = [
  { entityId: PILOT_ENCRYPTION_ENTITY_ID, fields: [noteField.mapEntry] },
]

export default defaultEncryptionMaps
