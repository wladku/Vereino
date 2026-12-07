// The session user's own push rows outside the commands (web push spec REQ-WP03, REQ-WP13; #1123): the device list,
// the test push, the click report, and the deletion of a deleted user's rows.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { renderLocalized } from '@/modules/foundation'
import { webPushErrors } from '../api/errors'
import { PushDelivery, PushPreference, PushSubscription } from '../data/entities'
import { URGENT_TTL_SECONDS } from '../lib/delivery-rules'
import { serializePayload, testCopy } from '../lib/push-copy'
import { clubFacts, type WebPushScope } from './directory'
import { queueRows } from './outbox'

export type DeviceView = { id: string; deviceLabel: string; createdAt: string; confirmedAt: string }

/** The user's devices, newest first (at most `MAX_DEVICES_PER_USER` since #1236; 50 bounds older rows). */
export async function listDevices(
  container: AwilixContainer,
  scope: WebPushScope,
  userId: string,
): Promise<DeviceView[]> {
  const em = container.resolve<EntityManager>('em').fork()
  const rows = await em.find(
    PushSubscription,
    { ...scope, userId },
    { fields: ['id', 'deviceLabel', 'createdAt', 'confirmedAt'], orderBy: { createdAt: 'desc' }, limit: 50 },
  )
  return rows.map((row) => ({
    id: row.id,
    deviceLabel: row.deviceLabel,
    createdAt: row.createdAt.toISOString(),
    confirmedAt: row.confirmedAt.toISOString(),
  }))
}

export const TEST_INTERVAL_MS = 60_000

/**
 * "Send a test" (REQ-WP03): one push to one own device, not counted in any cap; one per minute per user (429
 * `test_rate_limited`). Returns the delivery row.
 */
export async function sendTestPush(
  container: AwilixContainer,
  scope: WebPushScope,
  userId: string,
  subscriptionId: string,
  now: Date = new Date(),
): Promise<string> {
  const em = container.resolve<EntityManager>('em').fork()
  const subscription = await findOneWithDecryption(
    em,
    PushSubscription,
    { ...scope, userId, id: subscriptionId },
    undefined,
    scope,
  )
  if (!subscription) return webPushErrors.throw('subscription_not_found')
  const club = await clubFacts(container, scope)
  const copy = await renderLocalized(subscription.locale ?? club.locale, (t) =>
    testCopy((key, fallback) => t(key, fallback)),
  )
  const id = randomUUID()
  const payload = serializePayload({
    v: 1,
    id,
    category: 'test',
    ...copy,
    url: '/club/profile',
    tag: 'vereino-test',
    urgent: false,
  })
  // #1136: the count and the insert run under one lock per user, so two quick taps cannot both pass the limit.
  await em.transactional(async (tem) => {
    await tem.execute('select pg_advisory_xact_lock(hashtextextended(?, 0))', [
      `web_push.test:${scope.organizationId}:${userId}`,
    ])
    const recent = await tem.count(PushDelivery, {
      ...scope,
      userId,
      category: 'test',
      createdAt: { $gt: new Date(now.getTime() - TEST_INTERVAL_MS) },
    })
    if (recent > 0) return webPushErrors.throw('test_rate_limited')
    tem.persist(
      tem.create(PushDelivery, {
        id,
        ...scope,
        subscriptionId,
        userId,
        category: 'test',
        payload: payload as string,
        notBefore: now,
        expiresAt: new Date(now.getTime() + URGENT_TTL_SECONDS * 1000),
      }),
    )
  })
  await queueRows(scope, [id])
  return id
}

/** The click report of the service worker (metric): `clicked_at` set once on the user's own row. */
export async function recordClick(
  container: AwilixContainer,
  scope: WebPushScope,
  userId: string,
  deliveryId: string,
): Promise<void> {
  const em = container.resolve<EntityManager>('em').fork()
  const row = await em.findOne(PushDelivery, { ...scope, userId, id: deliveryId }, { fields: ['id', 'clickedAt'] })
  if (!row) return webPushErrors.throw('delivery_not_found')
  if (!row.clickedAt)
    await em.nativeUpdate(PushDelivery, { ...scope, id: row.id, clickedAt: null }, { clickedAt: new Date() })
}

/** A deleted user's devices, preferences and delivery rows in the club (REQ-WP13); a repeat deletes nothing. */
export async function deleteUserRows(container: AwilixContainer, scope: WebPushScope, userId: string): Promise<number> {
  const em = container.resolve<EntityManager>('em').fork()
  let deleted = 0
  deleted += await em.nativeDelete(PushDelivery, { ...scope, userId })
  deleted += await em.nativeDelete(PushSubscription, { ...scope, userId })
  deleted += await em.nativeDelete(PushPreference, { ...scope, userId })
  return deleted
}
