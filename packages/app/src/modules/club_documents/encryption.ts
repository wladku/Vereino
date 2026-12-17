// At-rest encryption of `club_documents` (participation declarations spec *Data Models*: the only free text about a
// person is the paper note; #1697): the note of a confirmation, with the club's tenant key. No equality lookup, no
// hash sibling, no search index. Document titles and texts are club texts, not personal data (the form warns).
import type { ModuleEncryptionMap } from '@open-mercato/shared/modules/encryption'
import { encryptedField } from '@/modules/foundation'

export const CONFIRMATION_ENCRYPTION_ENTITY_ID = 'club_documents:club_document_confirmation'

const confirmationFields = ['note'].map((field) =>
  encryptedField({ entityId: CONFIRMATION_ENCRYPTION_ENTITY_ID, field }),
)

export const defaultEncryptionMaps: ModuleEncryptionMap[] = [
  { entityId: CONFIRMATION_ENCRYPTION_ENTITY_ID, fields: confirmationFields.map((field) => field.mapEntry) },
]

export default defaultEncryptionMaps
