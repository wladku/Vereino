// At-rest encryption of `web_push` (web push spec *Data Models*, *Security* → Sensitive data; #1123): a subscription's
// endpoint is a capability URL and its keys decrypt the pushes, so all three are encrypted with the club's tenant key;
// the endpoint carries a lookup hash for the re-subscribe of the same device. A delivery's payload may name an activity
// and a time, so it is encrypted too. Nothing here is sent to a search index.
import type { ModuleEncryptionMap } from '@open-mercato/shared/modules/encryption'
import { encryptedField } from '@/modules/foundation'

export const SUBSCRIPTION_ENCRYPTION_ENTITY_ID = 'web_push:push_subscription'
export const DELIVERY_ENCRYPTION_ENTITY_ID = 'web_push:push_delivery'

export const subscriptionEndpoint = encryptedField({
  entityId: SUBSCRIPTION_ENCRYPTION_ENTITY_ID,
  field: 'endpoint',
  hash: true,
})

const subscriptionKeys = ['p256dh', 'auth'].map((field) =>
  encryptedField({ entityId: SUBSCRIPTION_ENCRYPTION_ENTITY_ID, field }),
)
const deliveryPayload = encryptedField({ entityId: DELIVERY_ENCRYPTION_ENTITY_ID, field: 'payload' })

export const defaultEncryptionMaps: ModuleEncryptionMap[] = [
  {
    entityId: SUBSCRIPTION_ENCRYPTION_ENTITY_ID,
    fields: [subscriptionEndpoint.mapEntry, ...subscriptionKeys.map((field) => field.mapEntry)],
  },
  { entityId: DELIVERY_ENCRYPTION_ENTITY_ID, fields: [deliveryPayload.mapEntry] },
]

export default defaultEncryptionMaps
