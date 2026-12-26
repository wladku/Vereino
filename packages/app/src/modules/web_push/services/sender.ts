// One Web Push request (web push spec REQ-WP08, DD-WP06; #1123). `web-push` builds the request — the payload
// encrypted for the device (RFC 8291, aes128gcm) and the VAPID `Authorization` header (RFC 8292) — and this file sends
// it with `fetch`: the endpoint is checked against the push-service allow-list again right before the request,
// redirects are never followed, no proxy is configured and every request has a timeout. Returns the HTTP status, or
// null when the push service did not answer.
import { generateRequestDetails } from 'web-push'
import { endpointAllowed, testEndpointsAllowed } from '../lib/endpoint-allow-list'
import { isUsablePublicKey } from '../lib/subscription-input'
import { vapidSubject, type VapidKeys } from '../lib/config'
import { SEND_TIMEOUT_MS } from '../lib/delivery-rules'

export type SendTarget = { endpoint: string; p256dh: string; auth: string }

export type SendOptions = { ttlSeconds: number; urgent: boolean; topic: string | null }

/**
 * `keys_invalid`: the device's own key cannot encrypt a payload, so the subscription is dead (#1236);
 * `request_invalid`: anything else the request builder refuses (for example the instance's VAPID keys), which is no
 * fault of the device.
 */
export type SendResult = {
  status: number | null
  refused?: 'endpoint_not_allowed' | 'keys_invalid' | 'request_invalid'
}

export async function sendPush(
  target: SendTarget,
  payload: string,
  options: SendOptions,
  keys: VapidKeys,
  env: Record<string, string | undefined> = process.env,
): Promise<SendResult> {
  if (!endpointAllowed(target.endpoint, testEndpointsAllowed(env)))
    return { status: null, refused: 'endpoint_not_allowed' }
  if (!isUsablePublicKey(target.p256dh)) return { status: null, refused: 'keys_invalid' }
  let details: ReturnType<typeof generateRequestDetails>
  try {
    details = generateRequestDetails(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      payload,
      {
        vapidDetails: { subject: vapidSubject(env), publicKey: keys.publicKey, privateKey: keys.privateKey },
        TTL: options.ttlSeconds,
        urgency: options.urgent ? 'high' : 'normal',
        ...(options.topic ? { topic: options.topic } : {}),
      },
    )
  } catch {
    return { status: null, refused: 'request_invalid' }
  }
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(details.headers)) {
    // `fetch` counts the body itself. A `Content-Length` of our own is refused ("invalid content-length header") on Node 25
    // once `undici` 8 is loaded in the process, and no push leaves the queue.
    if (name.toLowerCase() !== 'content-length') headers[name] = String(value)
  }
  try {
    const response = await fetch(details.endpoint, {
      method: details.method,
      headers,
      body: details.body ? new Uint8Array(details.body) : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
    await response.arrayBuffer().catch(() => undefined)
    return { status: response.status }
  } catch {
    return { status: null }
  }
}
