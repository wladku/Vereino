'use client'
// The browser side of push (web push spec REQ-WP01, REQ-WP03, *Proposed Solution* 7; #1123): the device facts, the
// subscription of this device, subscribe after a tap (the permission prompt only then), unsubscribe, and the confirm
// on app start. The routes are the caller's own; reads that may answer 403 by design never go through react-query.
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { OWN_FORBIDDEN_HEADERS, grantsFeature } from '@vereino/ui'
import {
  base64UrlToBytes,
  deviceLocale,
  deviceSupport,
  mayConfirmOnPanel,
  sameServerKey,
  type DeviceSupport,
} from '../lib/client-state'

export type PushConfig = { available: boolean; reason?: string; publicKey?: string; categories: string[] }
export type Device = { id: string; deviceLabel: string; createdAt: string; confirmedAt: string }
export type Preferences = {
  categories: Record<string, boolean>
  quietEnabled: boolean
  quietStart: string
  quietEnd: string
  offerDismissedAt?: string | null
  updatedAt: string | null
}

/** The id the server gave this device's subscription (marks "this device" in the list). */
export const CURRENT_DEVICE_KEY = 'vereino.push.subscriptionId'

export function readCurrentDeviceId(): string | null {
  try {
    return window.localStorage.getItem(CURRENT_DEVICE_KEY)
  } catch {
    return null
  }
}

function storeCurrentDeviceId(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(CURRENT_DEVICE_KEY, id)
    else window.localStorage.removeItem(CURRENT_DEVICE_KEY)
  } catch {
    // Private mode: the list just shows no "this device" mark.
  }
}

/** Whether the page runs as the installed app (`display-mode: standalone`, or iOS `navigator.standalone`). */
export function isStandalone(): boolean {
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
}

export function thisDeviceSupport(): DeviceSupport {
  const nav = window.navigator
  return deviceSupport({
    hasServiceWorker: 'serviceWorker' in nav,
    hasPushManager: 'PushManager' in window,
    hasNotification: 'Notification' in window,
    userAgent: nav.userAgent,
    standalone: isStandalone(),
  })
}

/** This device's "Not now" on the Today card (web push spec *UI* → Today card; #1124). */
export const OFFER_DISMISSED_KEY = 'vereino.push.offer.dismissedAt'

export function readOfferDismissedAt(): string | null {
  try {
    return window.localStorage.getItem(OFFER_DISMISSED_KEY)
  } catch {
    return null
  }
}

export function storeOfferDismissedAt(at: string): void {
  try {
    window.localStorage.setItem(OFFER_DISMISSED_KEY, at)
  } catch {
    // Private mode: the server copy still hides the card.
  }
}

export function permissionState(): 'default' | 'denied' | 'granted' {
  return 'Notification' in window ? Notification.permission : 'default'
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  return (await navigator.serviceWorker.getRegistration()) ?? null
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registration()
  return reg?.pushManager ? await reg.pushManager.getSubscription() : null
}

/**
 * The app-start check also runs on the `/club` pages that need no session (declaration, order, invitation links): a
 * refusal there must stay silent instead of sending the visitor to sign-in or to the access-denied page (#1134).
 */
const SILENT_REFUSAL_HEADERS = { 'x-om-unauthorized-redirect': '0', 'x-om-forbidden-redirect': '0' } as const

async function sendSubscription(subscription: PushSubscription, silent = false): Promise<string | null> {
  const json = subscription.toJSON()
  const call = await apiCall<{ id?: string }>('/api/web_push/subscriptions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(silent ? SILENT_REFUSAL_HEADERS : {}) },
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: json.keys,
      locale: deviceLocale(navigator.language),
    }),
  })
  const id = call.ok && typeof call.result?.id === 'string' ? call.result.id : null
  storeCurrentDeviceId(id)
  return id
}

export type SubscribeOutcome = 'on' | 'denied' | 'failed'

/** Turns push on for this device: the permission prompt (only after the tap), the browser subscription, the server row. */
export async function subscribeThisDevice(publicKey: string): Promise<SubscribeOutcome> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'failed'
  const reg = (await registration()) ?? (await navigator.serviceWorker.ready)
  try {
    const existing = await reg.pushManager.getSubscription()
    if (existing && !sameServerKey(existing.options.applicationServerKey, publicKey)) await existing.unsubscribe()
    const subscription =
      existing && sameServerKey(existing.options.applicationServerKey, publicKey)
        ? existing
        : await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey) })
    return (await sendSubscription(subscription)) ? 'on' : 'failed'
  } catch {
    return 'failed'
  }
}

/**
 * Turns push off for this device: the server row first, then the browser subscription. `silent` (the sign-out hook)
 * keeps a refusal from redirecting the page that is about to sign out (#1170).
 */
export async function unsubscribeThisDevice(options: { silent?: boolean } = {}): Promise<void> {
  const subscription = await currentSubscription()
  if (!subscription) return
  await apiCall('/api/web_push/subscriptions', {
    method: 'DELETE',
    headers: { 'content-type': 'application/json', ...(options.silent ? SILENT_REFUSAL_HEADERS : {}) },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  })
  await subscription.unsubscribe().catch(() => false)
  storeCurrentDeviceId(null)
}

/**
 * On app start (signed in, permission granted, a subscription in the browser): confirms it on the server, or — after a
 * key rotation — subscribes again with the new key. Silent: any refusal leaves things as they are. With `ownOnly` (the
 * panel pages, whose sign-out removes no subscription) it renews only a subscription this browser stored for the
 * signed-in user, never creates one or takes over another user's (#1166 review).
 */
export async function confirmThisDevice(options: { ownOnly?: boolean } = {}): Promise<void> {
  if (permissionState() !== 'granted') return
  const subscription = await currentSubscription()
  if (!subscription) return
  const config = await apiCall<PushConfig>('/api/web_push/config', { headers: SILENT_REFUSAL_HEADERS })
  if (!config.ok || !config.result?.available || !config.result.publicKey) return
  if (options.ownOnly) {
    const devices = await apiCall<{ items?: Device[] }>('/api/web_push/subscriptions', {
      headers: SILENT_REFUSAL_HEADERS,
    })
    const ownIds =
      devices.ok && Array.isArray(devices.result?.items) ? devices.result.items.map((device) => device.id) : null
    if (!mayConfirmOnPanel(readCurrentDeviceId(), ownIds)) return
  }
  if (sameServerKey(subscription.options.applicationServerKey, config.result.publicKey)) {
    await sendSubscription(subscription, true)
    return
  }
  await subscription.unsubscribe().catch(() => false)
  const reg = await registration()
  if (!reg) return
  const fresh = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: base64UrlToBytes(config.result.publicKey),
  })
  await sendSubscription(fresh, true)
}

/**
 * Whether the account may use push (`web_push.use`), asked before any other push read so a refusal never reaches the
 * page (#483 rule for widgets on `/club` spots).
 */
export async function pushFeatureGranted(): Promise<boolean> {
  const call = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ features: ['web_push.use'] }),
  })
  return (
    call.ok && Array.isArray(call.result?.granted) && grantsFeature(call.result.granted.map(String), 'web_push.use')
  )
}

// The settings reads answer 403 by design in a lapsed club (club access state, #1727): the header keeps the platform
// `apiFetch` quiet, and the section shows its own error state.
const OWN_REFUSAL = { headers: { ...OWN_FORBIDDEN_HEADERS } }

export async function fetchConfig(): Promise<PushConfig | null> {
  const call = await apiCall<PushConfig>('/api/web_push/config', OWN_REFUSAL)
  return call.ok && call.result ? call.result : null
}

export async function fetchDevices(): Promise<Device[] | null> {
  const call = await apiCall<{ items: Device[] }>('/api/web_push/subscriptions', OWN_REFUSAL)
  return call.ok && call.result ? call.result.items : null
}

export async function fetchPreferences(): Promise<Preferences | null> {
  const call = await apiCall<Preferences>('/api/web_push/preferences', OWN_REFUSAL)
  return call.ok && call.result ? call.result : null
}

export type SaveOutcome = { ok: true; preferences: Preferences } | { ok: false; conflict: boolean }

export async function savePreferences(body: Record<string, unknown>): Promise<SaveOutcome> {
  const call = await apiCall<Preferences>('/api/web_push/preferences', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (call.ok && call.result) return { ok: true, preferences: call.result }
  return { ok: false, conflict: call.status === 409 }
}

export async function removeDevice(id: string): Promise<boolean> {
  const call = await apiCall(`/api/web_push/subscriptions/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (call.ok && id === readCurrentDeviceId()) {
    await (await currentSubscription())?.unsubscribe().catch(() => false)
    storeCurrentDeviceId(null)
  }
  return call.ok
}

export async function sendTest(subscriptionId: string): Promise<'sent' | 'rate_limited' | 'failed'> {
  const call = await apiCall('/api/web_push/test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ subscriptionId }),
  })
  if (call.ok) return 'sent'
  return call.status === 429 ? 'rate_limited' : 'failed'
}
