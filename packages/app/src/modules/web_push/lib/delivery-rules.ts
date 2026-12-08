// The outbox rules of push (web push spec *Domain Vocabulary* → Delivery row, Dead subscription; REQ-WP06, REQ-WP10,
// REQ-WP13, Q-WP12; #1123): how a push-service answer settles a row, when a retry is due, when a waiting row is dropped,
// when a subscription is dead and how long settled rows are kept. Retention is the owner's decision of 2026-12-03 on
// #1081, kept as constants.
import { createHash } from 'node:crypto'

export const DELIVERY_STATUSES = [
  'queued',
  'sent',
  'gone',
  'failed',
  'skipped_read',
  'skipped_stale',
  'skipped_category',
  'collapsed',
] as const

export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number]

/** Backoff before attempts 2–5 (minutes); a row is tried at most 5 times and never after its TTL. */
export const RETRY_DELAYS_MINUTES = [1, 5, 15, 60] as const
export const MAX_ATTEMPTS = 5

/** A non-urgent push lives 12 hours on the push service and in the outbox; an urgent one 1 hour (DD-WP08). */
export const TTL_SECONDS = 12 * 3600
export const URGENT_TTL_SECONDS = 3600
export const STALE_AFTER_MS = 12 * 3_600_000

/** Retention (Q-WP12): settled rows 30 days; a subscription unconfirmed 60 days; 5 failures spanning 3 days. */
export const SETTLED_RETENTION_DAYS = 30
export const UNCONFIRMED_DAYS = 60
export const DEAD_FAILURE_COUNT = 5
export const DEAD_FAILURE_DAYS = 3

/** A lease long enough for one send with its timeout. */
export const LEASE_MS = 60_000
export const SEND_TIMEOUT_MS = 10_000

const DAY_MS = 86_400_000

export type SendOutcome = 'sent' | 'gone' | 'failed' | 'retry'

/** The outcome of a push-service answer; `null` = no answer (network error or timeout). */
export function classifyResponse(status: number | null): SendOutcome {
  if (status === null) return 'retry'
  if (status >= 200 && status < 300) return 'sent'
  if (status === 404 || status === 410) return 'gone'
  if (status === 429 || status >= 500) return 'retry'
  return 'failed'
}

export function ttlSeconds(urgent: boolean): number {
  return urgent ? URGENT_TTL_SECONDS : TTL_SECONDS
}

/**
 * When the next attempt is due after `attempts` attempts, or null when no attempt is left (5 tried, or the delay would
 * pass the row's expiry).
 */
export function nextAttemptAt(attempts: number, now: Date, expiresAt: Date): Date | null {
  if (attempts >= MAX_ATTEMPTS) return null
  const delay = RETRY_DELAYS_MINUTES[Math.min(Math.max(0, attempts - 1), RETRY_DELAYS_MINUTES.length - 1)] as number
  const next = new Date(now.getTime() + delay * 60_000)
  return next.getTime() < expiresAt.getTime() ? next : null
}

/** The instant a row stops being worth sending: its notification's version plus the TTL of its urgency. */
export function expiryOf(notificationCreatedAt: Date, urgent: boolean): Date {
  return new Date(notificationCreatedAt.getTime() + (urgent ? URGENT_TTL_SECONDS * 1000 : STALE_AFTER_MS))
}

export type SkipReason = 'skipped_read' | 'skipped_stale'

/**
 * Why a due row is dropped instead of sent (REQ-WP06): its notification was read (or is gone) — only for a row that
 * waited, an immediate send never reads the notification again — or it is older than its TTL.
 */
export function skipReason(
  row: { notificationCreatedAt: Date; urgent: boolean; waited: boolean },
  notification: { read: boolean } | null,
  now: Date,
): SkipReason | null {
  if (row.waited && (!notification || notification.read)) return 'skipped_read'
  return now.getTime() >= expiryOf(row.notificationCreatedAt, row.urgent).getTime() ? 'skipped_stale' : null
}

/** A subscription the daily cleanup deletes (REQ-WP10). */
export function isDeadSubscription(
  subscription: { failureCount: number; firstFailureAt: Date | null; confirmedAt: Date },
  now: Date,
): boolean {
  if (now.getTime() - subscription.confirmedAt.getTime() > UNCONFIRMED_DAYS * DAY_MS) return true
  return (
    subscription.failureCount >= DEAD_FAILURE_COUNT &&
    subscription.firstFailureAt !== null &&
    now.getTime() - subscription.firstFailureAt.getTime() >= DEAD_FAILURE_DAYS * DAY_MS
  )
}

/**
 * The most devices one user keeps in one club (#1236, security report M-7): a new subscribe beyond it drops the
 * devices confirmed longest ago, so every notification writes and queues at most this many delivery rows.
 */
export const MAX_DEVICES_PER_USER = 10

/**
 * The ids of a user's devices to drop so that at most `max` stay, the one just subscribed (`keepId`) always among
 * them: the devices confirmed longest ago go first (creation time breaks a tie).
 */
export function devicesOverLimit(
  devices: ReadonlyArray<{ id: string; confirmedAt: Date; createdAt: Date }>,
  keepId: string,
  max: number = MAX_DEVICES_PER_USER,
): string[] {
  const others = devices
    .filter((device) => device.id !== keepId)
    .sort((a, b) => b.confirmedAt.getTime() - a.confirmedAt.getTime() || b.createdAt.getTime() - a.createdAt.getTime())
  return others.slice(Math.max(0, max - 1)).map((device) => device.id)
}

export function daysBefore(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS)
}

/**
 * The `Topic` header (RFC 8030 §5.4: at most 32 URL-safe base64 characters): a second change of the same session
 * replaces the first on the push service.
 */
export function topicFor(category: string, sourceId: string): string {
  return createHash('sha256').update(`${category}:${sourceId}`).digest('base64url').slice(0, 32)
}

/**
 * A short device label from a user agent ("Android · Chrome"), or null when neither the system nor the browser is
 * known (the command then takes the catalog's generic label); the raw user agent is never stored.
 */
export function deviceLabel(userAgent: string | null | undefined): string | null {
  const ua = userAgent ?? ''
  const system = /iPhone|iPad|iPod/.test(ua)
    ? /iPad/.test(ua)
      ? 'iPad'
      : 'iPhone'
    : /Android/.test(ua)
      ? 'Android'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : null
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\/|FxiOS/.test(ua)
      ? 'Firefox'
      : /SamsungBrowser/.test(ua)
        ? 'Samsung Internet'
        : /Chrome\/|CriOS/.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : null
  const label = [system, browser].filter((part): part is string => part !== null).join(' · ')
  return label === '' ? null : label
}
