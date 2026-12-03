// The pure part of the push client (web push spec *Domain Vocabulary* → Supported device; REQ-WP01, REQ-WP02,
// REQ-WP11; #1123): which explanation the profile section shows for this device, and the key conversions the
// browser's `PushManager` needs. The browser calls live in `components/push-client.ts`.

export type DeviceFacts = {
  hasServiceWorker: boolean
  hasPushManager: boolean
  hasNotification: boolean
  userAgent: string
  /** `display-mode: standalone` (the installed app) or iOS `navigator.standalone`. */
  standalone: boolean
}

export type DeviceSupport = 'supported' | 'unsupported' | 'ios_not_installed'

export function isAppleMobile(userAgent: string): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && /Mobile\//.test(userAgent))
}

/** iPhone and iPad get push only in the installed app (iOS 16.4+); elsewhere the browser must have the three APIs. */
export function deviceSupport(facts: DeviceFacts): DeviceSupport {
  if (isAppleMobile(facts.userAgent) && !facts.standalone) return 'ios_not_installed'
  return facts.hasServiceWorker && facts.hasPushManager && facts.hasNotification ? 'supported' : 'unsupported'
}

export type PushViewState =
  | 'unavailable'
  | 'unsupported'
  | 'ios_not_installed'
  | 'denied'
  | 'off'
  | 'on'

/** The state the profile section shows; each has its own text and only `off` / `on` have a switch. */
export function pushViewState(input: {
  available: boolean
  support: DeviceSupport
  permission: 'default' | 'denied' | 'granted'
  subscribed: boolean
}): PushViewState {
  if (!input.available) return 'unavailable'
  if (input.support !== 'supported') return input.support
  if (input.permission === 'denied') return 'denied'
  return input.subscribed && input.permission === 'granted' ? 'on' : 'off'
}

/** A base64url VAPID public key as the bytes `applicationServerKey` takes. */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4)
  const binary = atob(base64)
  const bytes = new Uint8Array(new ArrayBuffer(binary.length))
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

/** Whether a subscription's `applicationServerKey` is the instance's current public key (after a rotation it is not). */
export function sameServerKey(current: ArrayBuffer | null | undefined, publicKey: string): boolean {
  if (!current) return false
  const expected = base64UrlToBytes(publicKey)
  const actual = new Uint8Array(current)
  return actual.length === expected.length && actual.every((byte, index) => byte === expected[index])
}

/** The language tag the server stores for the device ("pl", "en"); null for anything else. */
export function deviceLocale(language: string | null | undefined): string | null {
  const match = /^([a-z]{2})(?:-|$)/i.exec(language ?? '')
  return match ? (match[1] as string).toLowerCase() : null
}
