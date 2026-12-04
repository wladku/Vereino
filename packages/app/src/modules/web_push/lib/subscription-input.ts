// Validation of a browser push subscription (web push spec *Data Models* → `web_push_subscriptions`; REQ-WP01,
// REQ-WP08; #1123): the endpoint on the push-service allow-list, `p256dh` an uncompressed P-256 point (65 bytes) and
// `auth` a 16-byte secret, both base64url as `PushSubscription.toJSON()` gives them.
import { endpointAllowed } from './endpoint-allow-list'

export type SubscriptionKeys = { p256dh: string; auth: string }

export type SubscriptionProblem = 'invalid_subscription' | 'endpoint_not_allowed'

function decodedLength(value: string): number | null {
  const trimmed = value.replace(/=+$/, '')
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) return null
  return Buffer.from(trimmed, 'base64url').length
}

/** The base64url keys without padding, or null when their lengths are wrong. */
export function normalizedKeys(keys: SubscriptionKeys): SubscriptionKeys | null {
  const p256dh = keys.p256dh.trim().replace(/=+$/, '')
  const auth = keys.auth.trim().replace(/=+$/, '')
  if (decodedLength(p256dh) !== 65 || Buffer.from(p256dh, 'base64url')[0] !== 0x04) return null
  if (decodedLength(auth) !== 16) return null
  return { p256dh, auth }
}

/** Why a subscription is refused, or null when it may be stored. */
export function subscriptionProblem(
  endpoint: string,
  keys: SubscriptionKeys,
  allowTestEndpoints: boolean,
): SubscriptionProblem | null {
  if (!normalizedKeys(keys)) return 'invalid_subscription'
  return endpointAllowed(endpoint, allowTestEndpoints) ? null : 'endpoint_not_allowed'
}
