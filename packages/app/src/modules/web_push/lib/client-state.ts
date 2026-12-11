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

export type PushViewState = 'unavailable' | 'unsupported' | 'ios_not_installed' | 'denied' | 'off' | 'on'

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

/** The explanation shown instead of the device switch, per state (the i18n key). */
export const PUSH_STATE_TEXT: Record<Exclude<PushViewState, 'on' | 'off'>, string> = {
  unavailable: 'web_push.profile.state.unavailable',
  unsupported: 'web_push.profile.state.unsupported',
  ios_not_installed: 'web_push.profile.state.iosNotInstalled',
  denied: 'web_push.profile.state.denied',
}

/**
 * The explanation of a state for this page (#1300): inside the Android store app the blocked permission lives in the
 * phone's settings of the Vereino app, which has no browser settings, so `denied` names those instead.
 */
export function pushStateText(state: Exclude<PushViewState, 'on' | 'off'>, inStoreApp: boolean): string {
  return state === 'denied' && inStoreApp ? 'web_push.profile.state.deniedStoreApp' : PUSH_STATE_TEXT[state]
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
  return match ? match[1].toLowerCase() : null
}

/** "Not now" on the Today card hides it this long (web push spec *UI* → Today card; REQ-WP01, #1124). */
export const OFFER_SNOOZE_MS = 30 * 86_400_000

/** Whether a "Not now" stored at `dismissedAt` (ISO text, or null) still hides the card at `now`. */
export function offerSnoozed(dismissedAt: string | null | undefined, now: Date): boolean {
  if (!dismissedAt) return false
  const at = new Date(dismissedAt).getTime()
  return !Number.isNaN(at) && now.getTime() - at < OFFER_SNOOZE_MS
}

/**
 * The device half of the Today card's rule: only in the installed app, on a device with push, while the browser has
 * not been asked yet and this device's "Not now" is not recent. Only then does the card read anything from the server.
 */
export function mayOfferOnDevice(input: {
  support: DeviceSupport
  standalone: boolean
  permission: 'default' | 'denied' | 'granted'
  localDismissedAt: string | null
  now: Date
}): boolean {
  return (
    input.standalone &&
    input.support === 'supported' &&
    input.permission === 'default' &&
    !offerSnoozed(input.localDismissedAt, input.now)
  )
}

/** The server half: push available, no subscription in this browser, and no recent "Not now" from another device. */
export function mayOfferForAccount(input: {
  available: boolean
  subscribed: boolean
  serverDismissedAt: string | null
  now: Date
}): boolean {
  return input.available && !input.subscribed && !offerSnoozed(input.serverDismissedAt, input.now)
}

/**
 * Whether the app-start confirm on a panel page may renew this browser's subscription (#1166 review): only when the
 * id this browser stored at subscribe time is one of the signed-in user's own devices. The panel's sign-out (the
 * platform's) removes no subscription, so on a shared office computer the next person would otherwise take over the
 * previous user's subscription (or get a new one) without ever turning push on.
 */
export function mayConfirmOnPanel(storedId: string | null, ownDeviceIds: readonly string[] | null): boolean {
  return storedId !== null && ownDeviceIds !== null && ownDeviceIds.includes(storedId)
}

/** The platform's logout route, the target of the panel user menu's sign-out form. */
export const LOGOUT_PATH = '/api/auth/logout'

/**
 * Whether a submitted form is the panel's sign-out (#1170): its resolved `action` (the absolute URL `form.action`
 * returns) is this origin's logout route. The platform's user menu posts that form with no hook of its own, so the push
 * client catches its submit to remove this device's subscription first.
 */
export function isSignOutFormAction(action: string | null | undefined, origin: string): boolean {
  if (!action) return false
  try {
    const url = new URL(action, origin)
    return url.origin === origin && url.pathname.replace(/\/+$/, '') === LOGOUT_PATH
  } catch {
    return false
  }
}
