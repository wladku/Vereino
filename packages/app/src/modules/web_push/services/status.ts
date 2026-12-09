// `web_push status --tenant <id> --org <id>` (web push spec *Users, permissions and scope*, operator row; #1367): the
// counts of one club, read in that club's scope only (no system-scope read; out of scope: counts across clubs). Counts
// only: no endpoint, key, user id or payload leaves.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { PushPreference, PushSubscription } from '../data/entities'
import type { Unavailability } from '../lib/config'
import type { DeliveryStatus } from '../lib/delivery-rules'
import { STATUS_DELIVERY_DAYS, deliveryCounts, statusWindows, type StatusScope } from '../lib/status'
import { pushAvailability } from './vapid'

export type WebPushStatusReport = {
  /** Whether push is available on this instance, and why not. */
  push: { available: boolean; reason: Unavailability | null }
  /** Subscriptions confirmed within 60 days, and those confirmed longer ago (the cleanup deletes them). */
  subscriptions: { confirmed: number; unconfirmed: number }
  /** Users with saved push preferences. */
  preferences: number
  /** Delivery rows written in the last 7 days, by state. */
  deliveries: { days: number } & Record<DeliveryStatus, number>
}

export async function webPushStatus(
  container: AwilixContainer,
  scope: StatusScope,
  now: Date = new Date(),
): Promise<WebPushStatusReport> {
  const em = container.resolve<EntityManager>('em').fork()
  const where = { tenantId: scope.tenantId, organizationId: scope.organizationId }
  const { unconfirmedBefore, deliveriesSince } = statusWindows(now)
  const unconfirmed = await em.count(PushSubscription, { ...where, confirmedAt: { $lt: unconfirmedBefore } })
  const total = await em.count(PushSubscription, where)
  const preferences = await em.count(PushPreference, where)
  const rows = await em.execute<Array<{ status: string; count: string }>>(
    `select status, count(*) as count from web_push_deliveries
      where tenant_id = ? and organization_id = ? and created_at >= ?
      group by status`,
    [scope.tenantId, scope.organizationId, deliveriesSince],
  )
  const availability = await pushAvailability()
  return {
    push: { available: availability.available, reason: availability.available ? null : availability.reason },
    subscriptions: { confirmed: total - unconfirmed, unconfirmed },
    preferences,
    deliveries: { days: STATUS_DELIVERY_DAYS, ...deliveryCounts(rows) },
  }
}
