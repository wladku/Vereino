// At-rest encryption of `lifts` (parent lifts spec *Data Models*: free text about people is encrypted; #922): the pickup
// place and the note of an offer, the pickup place and the message of a request, with the club's tenant key. None has
// an equality lookup, so none carries a hash sibling, and none is sent to a search index.
import type { ModuleEncryptionMap } from '@open-mercato/shared/modules/encryption'
import { encryptedField } from '@/modules/foundation'

export const OFFER_ENCRYPTION_ENTITY_ID = 'lifts:lift_offer'
export const REQUEST_ENCRYPTION_ENTITY_ID = 'lifts:lift_request'

const offerFields = ['pickup_place', 'note'].map((field) =>
  encryptedField({ entityId: OFFER_ENCRYPTION_ENTITY_ID, field }),
)
const requestFields = ['pickup_place', 'message'].map((field) =>
  encryptedField({ entityId: REQUEST_ENCRYPTION_ENTITY_ID, field }),
)

export const defaultEncryptionMaps: ModuleEncryptionMap[] = [
  { entityId: OFFER_ENCRYPTION_ENTITY_ID, fields: offerFields.map((field) => field.mapEntry) },
  { entityId: REQUEST_ENCRYPTION_ENTITY_ID, fields: requestFields.map((field) => field.mapEntry) },
]

export default defaultEncryptionMaps
