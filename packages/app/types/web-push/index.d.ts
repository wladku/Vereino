// The part of `web-push` 4.0.0 (MPL-2.0, web push spec Q-WP01; #1123) that `web_push/services/sender.ts` uses: the
// request details (RFC 8291 encryption, RFC 8292 VAPID headers) and the key generator. The package ships no types.
declare module 'web-push' {
  export type PushSubscriptionInput = { endpoint: string; keys: { p256dh: string; auth: string } }
  export type RequestOptions = {
    vapidDetails: { subject: string; publicKey: string; privateKey: string }
    TTL?: number
    urgency?: 'very-low' | 'low' | 'normal' | 'high'
    topic?: string
    contentEncoding?: 'aes128gcm' | 'aesgcm'
  }
  export type RequestDetails = {
    method: string
    headers: Record<string, string | number>
    body: Buffer | null
    endpoint: string
  }
  export function generateRequestDetails(
    subscription: PushSubscriptionInput,
    payload: string | Buffer | null,
    options: RequestOptions,
  ): RequestDetails
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string }
}
