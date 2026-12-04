// web_push records of the cross-club isolation guard (#628; web push spec REQ-WP03, #1123): the guardian subscribes one
// device (an endpoint of the integration runner's loopback stub address, which nothing listens on), saves preferences
// and asks for a test push, so each club holds a subscription and a delivery row the probes can address.
import { createECDH, randomBytes, randomUUID } from 'node:crypto'
import type { ModuleSeed } from './seed'

export const seedWebPush: ModuleSeed = async ({ seeded, api }) => {
  const { refs, tokens } = seeded
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  const endpoint = `http://127.0.0.1:9/push/isolation-${randomUUID()}`
  const subscribed = await api<{ id?: string }>('POST', '/api/web_push/subscriptions', {
    token: tokens.guardian,
    data: {
      endpoint,
      keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') },
      locale: 'pl',
    },
    status: 201,
  })
  refs.pushSubscription = String(subscribed.body?.id)
  refs.pushEndpoint = endpoint
  const preferences = await api<{ updatedAt?: string | null }>('GET', '/api/web_push/preferences', {
    token: tokens.guardian,
  })
  await api('PUT', '/api/web_push/preferences', {
    token: tokens.guardian,
    data: { updatedAt: preferences.body?.updatedAt ?? null, quietEnabled: false },
  })
  const test = await api<{ id?: string }>('POST', '/api/web_push/test', {
    token: tokens.guardian,
    data: { subscriptionId: refs.pushSubscription },
    status: 202,
  })
  refs.pushDelivery = String(test.body?.id)
}
