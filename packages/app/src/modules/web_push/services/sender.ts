// One Web Push request (web push spec REQ-WP08, DD-WP06; #1123). `web-push` builds the request — the payload
// encrypted for the device (RFC 8291, aes128gcm) and the VAPID `Authorization` header (RFC 8292) — and this file sends
// it with `fetch`: the endpoint is checked against the push-service allow-list again right before the request,
// redirects are never followed, no proxy is configured and every request has a timeout. Returns the HTTP status, or
// null when the push service did not answer.
import { generateRequestDetails } from 'web-push'
import { endpointAllowed, testEndpointsAllowed } from '../lib/endpoint-allow-list'
import { vapidSubject, type VapidKeys } from '../lib/config'
import { SEND_TIMEOUT_MS } from '../lib/delivery-rules'

export type SendTarget = { endpoint: string; p256dh: string; auth: string }

export type SendOptions = { ttlSeconds: number; urgent: boolean; topic: string | null }

export type SendResult = { status: number | null; refused?: 'endpoint_not_allowed' | 'request_invalid' }

export async function sendPush(
  target: SendTarget,
  payload: string,
  options: SendOptions,
  keys: VapidKeys,
  env: Record<string, string | undefined> = process.env,
): Promise<SendResult> {
  if (!endpointAllowed(target.endpoint, testEndpointsAllowed(env)))
    return { status: null, refused: 'endpoint_not_allowed' }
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
  for (const [name, value] of Object.entries(details.headers)) headers[name] = String(value)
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
