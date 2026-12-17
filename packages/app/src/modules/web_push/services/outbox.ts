// The push outbox (web push spec DD-WP01, DD-WP07, DD-WP08, REQ-WP05, REQ-WP06, REQ-WP09, REQ-WP10; #1123).
// - `enqueueForNotification`: the `notifications.created` subscriber's work — loads the stored notification (scope,
//   recipient and type from the row, never from the payload), looks the type up in the allow-list and writes one row
//   per active device of the recipient, deferred to the end of quiet hours unless urgent; due rows go to the queue.
// - `deliverRow`: leases one due row, drops it when its notification was read (a row that waited) or it is stale,
//   applies the per-person cap (REQ-WP09, #1124: six non-urgent pushes a device an hour, then one collapsed notice),
//   paces the club, sends and settles the row and the subscription (404/410 deletes the subscription at once).
// - `sweepClub` / `cleanupClub`: the club jobs — due rows that waited or wait for a retry; dead subscriptions and
//   settled rows past retention.
import { randomUUID } from 'node:crypto'
import { LockMode, UniqueConstraintViolationException } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createModuleQueue, type Queue } from '@open-mercato/queue'
import { findOneWithDecryption, findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { vocabularyFallbackT } from '@vereino/core'
import {
  CLUB_TITLE_SUFFIX,
  CLUB_TITLE_VARIABLE,
  baseTitleKey,
  notificationVocabulary,
  renderLocalized,
  withoutVocabulary,
} from '@/modules/foundation'
import { PushDelivery, PushPreference, PushSubscription } from '../data/entities'
import { COLLAPSED_TAG, capDecision, capWindowStart, type CapDecision } from '../lib/cap'
import { entryForTitleKey, storedCategories, type PushCategory } from '../lib/categories'
import { clubSendsPerSecond } from '../lib/config'
import {
  LEASE_MS,
  SETTLED_RETENTION_DAYS,
  classifyResponse,
  daysBefore,
  expiryOf,
  isDeadSubscription,
  nextAttemptAt,
  skipReason,
  topicFor,
  ttlSeconds,
  type DeliveryStatus,
} from '../lib/delivery-rules'
import { createClubPacer } from '../lib/pacing'
import {
  collapsedCopy,
  pushTopicKey,
  pushUrl,
  clubForTitle,
  renderPushCopy,
  serializePayload,
  type PushPayload,
} from '../lib/push-copy'
import { DEFAULT_QUIET_HOURS, quietEndAfter } from '../lib/quiet-hours'
import { isUrgentSessionChange } from '../lib/urgency'
import {
  clubFacts,
  notificationSeen,
  occurrenceStart,
  readNotification,
  type StoredNotification,
  type WebPushScope,
} from './directory'
import { resolveAllowListEntry } from './allow-list'
import { sendPush } from './sender'
import { pushAvailability } from './vapid'

const logger = createLogger('web_push').child({ component: 'outbox' })

export const DELIVER_QUEUE = 'web-push-deliver'
export type DeliverJob = { deliveryId: string; tenantId: string; organizationId: string }

/** At most this many rows per club and sweep run. */
export const SWEEP_LIMIT = 500

let queue: Queue<DeliverJob> | null = null

function deliverQueue(): Queue<DeliverJob> {
  queue ??= createModuleQueue<DeliverJob>(DELIVER_QUEUE, { concurrency: 5 })
  return queue
}

let pacer: ReturnType<typeof createClubPacer> | null = null

function clubPacer() {
  pacer ??= createClubPacer({ max: clubSendsPerSecond(process.env) })
  return pacer
}

/** Puts due rows on the queue (the worker sends them); a queue failure leaves them to the sweep. */
export async function queueRows(scope: WebPushScope, deliveryIds: readonly string[]): Promise<void> {
  for (const deliveryId of deliveryIds) {
    try {
      await deliverQueue().enqueue({ deliveryId, ...scope })
    } catch (error: unknown) {
      logger.warn('Push queue unavailable; the sweep sends the row', { deliveryId, err: error })
    }
  }
}

export type NotificationEvent = {
  notificationId: string
  recipientUserId: string
  tenantId: string
  organizationId: string | null
}

type PreferenceFacts = { categories: Record<PushCategory, boolean>; quiet: typeof DEFAULT_QUIET_HOURS }

async function preferencesOf(em: EntityManager, scope: WebPushScope, userId: string): Promise<PreferenceFacts> {
  const row = await em.findOne(PushPreference, { ...scope, userId })
  if (!row) return { categories: storedCategories(null), quiet: DEFAULT_QUIET_HOURS }
  return {
    categories: storedCategories(row.categories),
    quiet: { enabled: row.quietEnabled, start: row.quietStart, end: row.quietEnd },
  }
}

async function isUrgent(
  container: AwilixContainer,
  scope: WebPushScope,
  notification: StoredNotification,
  sessionChange: boolean,
  now: Date,
): Promise<boolean> {
  if (!sessionChange || notification.sourceEntityType !== 'activities:occurrence' || !notification.sourceEntityId) {
    return false
  }
  const startsAt = await occurrenceStart(container, scope, notification.sourceEntityId)
  return isUrgentSessionChange(true, startsAt, now)
}

/**
 * The `notifications.created` subscriber's work (REQ-WP05): returns the ids of the rows written. Idempotent on
 * (`notification_id`, `notification_created_at`, `subscription_id`).
 */
export async function enqueueForNotification(
  container: AwilixContainer,
  event: NotificationEvent,
  now: Date = new Date(),
): Promise<string[]> {
  const availability = await pushAvailability()
  if (!availability.available) return []
  const em = container.resolve<EntityManager>('em').fork()
  const notification = await readNotification(em, event.notificationId, {
    tenantId: event.tenantId,
    organizationId: event.organizationId,
  })
  if (!notification || !notification.organizationId || notification.recipientUserId !== event.recipientUserId) return []
  // Built-in or registered by a module (#1700); a type on neither list is never pushed.
  const listed = resolveAllowListEntry(container, notification.type)
  if (!listed) return []
  // A linked person's title key carries the club variant's suffix (DD-GA12, #1143); the variant is chosen by the base.
  const allowed = entryForTitleKey(listed, baseTitleKey(notification.titleKey))
  const scope = { tenantId: notification.tenantId, organizationId: notification.organizationId }
  const subscriptions = await findWithDecryption(
    em,
    PushSubscription,
    { ...scope, userId: notification.recipientUserId },
    {},
    scope,
  )
  if (subscriptions.length === 0) return []
  const existing = await em.find(
    PushDelivery,
    { ...scope, notificationId: notification.id, notificationCreatedAt: notification.createdAt },
    { fields: ['subscriptionId'] },
  )
  const done = new Set(existing.map((row) => row.subscriptionId))
  const fresh = subscriptions.filter((subscription) => !done.has(subscription.id))
  if (fresh.length === 0) return []
  const preferences = await preferencesOf(em, scope, notification.recipientUserId)
  const club = await clubFacts(container, scope)
  const enabled = preferences.categories[allowed.category]
  const urgent = enabled && (await isUrgent(container, scope, notification, allowed.sessionChange, now))
  const quietEnd = urgent ? null : quietEndAfter(now, club.timeZone, preferences.quiet)
  const notBefore = quietEnd ?? now
  const topicKey = pushTopicKey(allowed.topic, notification)
  const topic = topicKey ? topicFor(allowed.category, topicKey) : null
  const url = pushUrl(notification)
  const variables = { ...(notification.titleVariables ?? {}), ...(notification.bodyVariables ?? {}) }
  // A linked person's push names the club too (D-054 §3, #1219); only the club variant's title key carries it.
  const clubName = clubForTitle(withoutVocabulary(notification.titleKey), notification.titleVariables, {
    suffix: CLUB_TITLE_SUFFIX,
    variable: CLUB_TITLE_VARIABLE,
  })
  // The push speaks the words the notification was stored in (section vocabulary spec DD-SV06, #1683).
  const vocabulary = notificationVocabulary(notification)
  const written: { id: string; due: boolean }[] = []
  for (const subscription of fresh) {
    const locale = subscription.locale ?? club.locale
    const copy = await renderLocalized(locale, (baseT, resolved) => {
      const t = vocabularyFallbackT(baseT, vocabulary)
      return renderPushCopy((key, fallback, params) => t(key, fallback, params), allowed, variables, resolved, clubName)
    })
    const row = em.create(PushDelivery, {
      id: randomUUID(),
      ...scope,
      notificationId: notification.id,
      notificationCreatedAt: notification.createdAt,
      subscriptionId: subscription.id,
      userId: notification.recipientUserId,
      category: allowed.category,
      urgent,
      payload: '',
      topic,
      status: enabled ? 'queued' : 'skipped_category',
      notBefore,
      deferred: quietEnd !== null,
      expiresAt: expiryOf(notification.createdAt, urgent),
      settledAt: enabled ? null : now,
    })
    const payload: PushPayload = {
      v: 1,
      id: row.id,
      category: allowed.category,
      ...copy,
      url,
      tag: topic ?? row.id,
      urgent,
    }
    row.payload = serializePayload(payload) ?? JSON.stringify({ ...payload, body: '' })
    try {
      em.persist(row)
      await em.flush()
      written.push({ id: row.id, due: enabled && quietEnd === null })
    } catch (error: unknown) {
      // A replayed event raced this one: the other writer's row stands.
      if (!(error instanceof UniqueConstraintViolationException)) throw error
      em.clear()
    }
  }
  await queueRows(
    scope,
    written.filter((row) => row.due).map((row) => row.id),
  )
  return written.map((row) => row.id)
}

/** Leases a due row for one send; false when another worker holds it or it is not due. */
async function lease(em: EntityManager, scope: WebPushScope, deliveryId: string, now: Date): Promise<boolean> {
  const leased = await em.nativeUpdate(
    PushDelivery,
    {
      ...scope,
      id: deliveryId,
      status: 'queued',
      notBefore: { $lte: now },
      $and: [
        { $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }] },
        { $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] },
      ],
    },
    { leaseUntil: new Date(now.getTime() + LEASE_MS) },
  )
  return leased > 0
}

async function settle(
  em: EntityManager,
  scope: WebPushScope,
  deliveryId: string,
  status: DeliveryStatus,
  now: Date,
  extra: Partial<Pick<PushDelivery, 'attempts' | 'lastErrorCode' | 'sentAt'>> = {},
): Promise<void> {
  await em.nativeUpdate(
    PushDelivery,
    { ...scope, id: deliveryId },
    { status, settledAt: now, leaseUntil: null, nextAttemptAt: null, updatedAt: now, ...extra },
  )
}

export type DeliverOutcome = DeliveryStatus | 'not_due' | 'retry'

/**
 * The per-person cap of one due row (REQ-WP09). The device's row is locked for the count, and a row that is sent (or the
 * collapsed notice) reserves its place with `sent_at` before the send, so parallel workers never send a seventh push;
 * a retry gives the place back. A collapsed notice that waits for a retry stays the notice and keeps its place, so no
 * second notice is chosen meanwhile.
 */
async function applyCap(em: EntityManager, scope: WebPushScope, row: PushDelivery, now: Date): Promise<CapDecision> {
  if (row.topic === COLLAPSED_TAG) return 'collapse_notice'
  if (row.urgent || row.category === 'test') return 'send'
  return em.transactional(async (tem) => {
    await tem.findOne(
      PushSubscription,
      { ...scope, id: row.subscriptionId },
      { lockMode: LockMode.PESSIMISTIC_WRITE, fields: ['id'] },
    )
    const inWindow = {
      ...scope,
      subscriptionId: row.subscriptionId,
      id: { $ne: row.id },
      urgent: false,
      category: { $ne: 'test' as const },
      status: { $in: ['sent', 'queued'] as DeliveryStatus[] },
      sentAt: { $gte: capWindowStart(now) },
    }
    const sentInWindow = await tem.count(PushDelivery, {
      ...inWindow,
      $or: [{ topic: null }, { topic: { $ne: COLLAPSED_TAG } }],
    })
    const notices = await tem.count(PushDelivery, { ...inWindow, topic: COLLAPSED_TAG })
    const decision = capDecision({
      urgent: row.urgent,
      category: row.category,
      sentInWindow,
      noticeInWindow: notices > 0,
    })
    if (decision !== 'collapsed') {
      await tem.nativeUpdate(
        PushDelivery,
        { ...scope, id: row.id },
        decision === 'collapse_notice' ? { sentAt: now, topic: COLLAPSED_TAG } : { sentAt: now },
      )
    }
    return decision
  })
}

/** The collapsed notice in the device's language (else the club's): a fixed text, opening the member home. */
async function collapsedPayload(
  container: AwilixContainer,
  scope: WebPushScope,
  rowId: string,
  deviceLocale: string | null | undefined,
): Promise<string> {
  const locale = deviceLocale ?? (await clubFacts(container, scope)).locale
  const copy = await renderLocalized(locale, (t) => collapsedCopy((key, fallback) => t(key, fallback)))
  const payload: PushPayload = {
    v: 1,
    id: rowId,
    category: 'collapsed',
    ...copy,
    url: '/club',
    tag: COLLAPSED_TAG,
    urgent: false,
  }
  return serializePayload(payload) as string
}

/** Sends one row (the queue worker and the sweep). */
export async function deliverRow(
  container: AwilixContainer,
  scope: WebPushScope,
  deliveryId: string,
  now: () => Date = () => new Date(),
): Promise<DeliverOutcome> {
  const em = container.resolve<EntityManager>('em').fork()
  const startedAt = now()
  if (!(await lease(em, scope, deliveryId, startedAt))) return 'not_due'
  const row = await findOneWithDecryption(em, PushDelivery, { ...scope, id: deliveryId }, undefined, scope)
  if (!row) return 'not_due'
  const subscription = await findOneWithDecryption(
    em,
    PushSubscription,
    { ...scope, id: row.subscriptionId, userId: row.userId },
    undefined,
    scope,
  )
  if (!subscription) {
    await settle(em, scope, row.id, 'gone', startedAt)
    return 'gone'
  }
  if (row.notificationId && row.notificationCreatedAt) {
    const notification = row.deferred ? await readNotification(em, row.notificationId, scope) : null
    const skip = skipReason(
      { notificationCreatedAt: row.notificationCreatedAt, urgent: row.urgent, waited: row.deferred },
      row.deferred ? { read: notificationSeen(notification) } : { read: false },
      startedAt,
    )
    if (skip) {
      await settle(em, scope, row.id, skip, startedAt)
      return skip
    }
  } else if (startedAt.getTime() >= row.expiresAt.getTime()) {
    await settle(em, scope, row.id, 'skipped_stale', startedAt)
    return 'skipped_stale'
  }
  const availability = await pushAvailability()
  if (!availability.available) {
    // Push was switched off after the row was written: it is never sent.
    await settle(em, scope, row.id, 'failed', startedAt, { lastErrorCode: availability.reason })
    return 'failed'
  }
  const cap = await applyCap(em, scope, row, startedAt)
  if (cap === 'collapsed') {
    await settle(em, scope, row.id, 'collapsed', startedAt)
    return 'collapsed'
  }
  const payload =
    cap === 'collapse_notice' ? await collapsedPayload(container, scope, row.id, subscription.locale) : row.payload
  // The slot is held until the send has finished (REQ-WP09 counts what the push service receives).
  const sendDone = await clubPacer().acquire(scope.organizationId)
  let result: Awaited<ReturnType<typeof sendPush>>
  try {
    result = await sendPush(
      { endpoint: subscription.endpoint, p256dh: subscription.p256dh, auth: subscription.auth },
      payload,
      {
        // The push service keeps the message until the row would be stale anyway (at least a minute).
        ttlSeconds: Math.min(
          ttlSeconds(row.urgent),
          Math.max(60, Math.floor((row.expiresAt.getTime() - startedAt.getTime()) / 1000)),
        ),
        urgent: row.urgent,
        topic: cap === 'collapse_notice' ? COLLAPSED_TAG : (row.topic ?? null),
      },
      availability.keys,
    )
  } finally {
    sendDone()
  }
  const attempts = row.attempts + 1
  const finishedAt = now()
  if (result.refused === 'keys_invalid') {
    // #1236: the device's key cannot be used for any push — the subscription is dead, deleted at once as for 404/410.
    await settle(em, scope, row.id, 'gone', finishedAt, { attempts, lastErrorCode: result.refused })
    await em.nativeDelete(PushSubscription, { ...scope, id: subscription.id })
    return 'gone'
  }
  if (result.refused) {
    // #1236: any other refusal counts against the subscription, so the daily cleanup's failure rule (5 over 3 days)
    // removes a row that can never be sent instead of keeping it until the 60-day rule. Never deleted at once: an
    // instance-wide fault (the VAPID keys) would otherwise delete every device.
    await settle(em, scope, row.id, 'failed', finishedAt, { attempts, lastErrorCode: result.refused })
    await em.nativeUpdate(
      PushSubscription,
      { ...scope, id: subscription.id },
      { failureCount: subscription.failureCount + 1, firstFailureAt: subscription.firstFailureAt ?? finishedAt },
    )
    return 'failed'
  }
  const outcome = classifyResponse(result.status)
  const code = result.status === null ? 'no_answer' : `http_${String(result.status)}`
  if (outcome === 'sent') {
    await settle(em, scope, row.id, 'sent', finishedAt, { attempts, sentAt: finishedAt, lastErrorCode: null })
    await em.nativeUpdate(
      PushSubscription,
      { ...scope, id: subscription.id },
      { lastSuccessAt: finishedAt, failureCount: 0, firstFailureAt: null },
    )
    return 'sent'
  }
  if (outcome === 'gone') {
    // REQ-WP10: the push service says the subscription is gone — delete it at once (hard delete).
    await settle(em, scope, row.id, 'gone', finishedAt, { attempts, lastErrorCode: code })
    await em.nativeDelete(PushSubscription, { ...scope, id: subscription.id })
    return 'gone'
  }
  await em.nativeUpdate(
    PushSubscription,
    { ...scope, id: subscription.id },
    { failureCount: subscription.failureCount + 1, firstFailureAt: subscription.firstFailureAt ?? finishedAt },
  )
  const next = outcome === 'retry' ? nextAttemptAt(attempts, finishedAt, row.expiresAt) : null
  if (outcome === 'failed') {
    // A refusal no retry can fix (413 = a payload bug, 400/401/403 = keys or headers): logged for the operator, with
    // ids and the status only — never the endpoint or the payload (#1136).
    logger.warn('Push refused by the push service', {
      deliveryId: row.id,
      subscriptionId: subscription.id,
      organizationId: scope.organizationId,
      status: result.status,
      payloadBytes: Buffer.byteLength(row.payload, 'utf8'),
    })
  }
  if (!next) {
    await settle(em, scope, row.id, 'failed', finishedAt, { attempts, lastErrorCode: code })
    return 'failed'
  }
  await em.nativeUpdate(
    PushDelivery,
    { ...scope, id: row.id },
    // A push waiting for its retry gives its place under the cap back until it is sent (`applyCap`); the collapsed
    // notice keeps it.
    {
      attempts,
      lastErrorCode: code,
      nextAttemptAt: next,
      leaseUntil: null,
      ...(cap === 'collapse_notice' ? {} : { sentAt: null }),
      updatedAt: finishedAt,
    },
  )
  return 'retry'
}

/** `web_push:sweep` (every 5 minutes, one club): sends the due rows that waited for quiet hours or a retry. */
export async function sweepClub(
  container: AwilixContainer,
  scope: WebPushScope,
  now: Date = new Date(),
): Promise<Record<string, number>> {
  const em = container.resolve<EntityManager>('em').fork()
  const due = await em.find(
    PushDelivery,
    {
      ...scope,
      status: 'queued',
      notBefore: { $lte: now },
      $and: [
        { $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }] },
        { $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] },
      ],
    },
    { fields: ['id'], orderBy: { notBefore: 'asc' }, limit: SWEEP_LIMIT },
  )
  const counts: Record<string, number> = {}
  for (const row of due) {
    const outcome = await deliverRow(container, scope, row.id)
    counts[outcome] = (counts[outcome] ?? 0) + 1
  }
  return counts
}

/**
 * `web_push:cleanup` (daily, one club; REQ-WP10, REQ-WP13): deletes the dead subscriptions (5 failures over 3 days, or
 * 60 days unconfirmed) and the settled rows older than 30 days; queued rows past their expiry are settled as stale.
 */
export async function cleanupClub(
  container: AwilixContainer,
  scope: WebPushScope,
  now: Date = new Date(),
): Promise<{ subscriptionsDeleted: number; deliveriesDeleted: number; deliveriesExpired: number }> {
  const em = container.resolve<EntityManager>('em').fork()
  const subscriptions = await em.find(
    PushSubscription,
    { ...scope },
    { fields: ['id', 'failureCount', 'firstFailureAt', 'confirmedAt'] },
  )
  const dead = subscriptions
    .filter((row) =>
      isDeadSubscription(
        { failureCount: row.failureCount, firstFailureAt: row.firstFailureAt ?? null, confirmedAt: row.confirmedAt },
        now,
      ),
    )
    .map((row) => row.id)
  const subscriptionsDeleted =
    dead.length > 0 ? await em.nativeDelete(PushSubscription, { ...scope, id: { $in: dead } }) : 0
  const deliveriesExpired = await em.nativeUpdate(
    PushDelivery,
    { ...scope, status: 'queued', expiresAt: { $lte: now } },
    { status: 'skipped_stale', settledAt: now, leaseUntil: null, updatedAt: now },
  )
  const deliveriesDeleted = await em.nativeDelete(PushDelivery, {
    ...scope,
    status: { $ne: 'queued' },
    settledAt: { $lt: daysBefore(now, SETTLED_RETENTION_DAYS) },
  })
  return { subscriptionsDeleted, deliveriesDeleted, deliveriesExpired }
}
