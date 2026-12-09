// The pure parts of the shell command `web_push status --tenant <id> --org <id>` (web push spec *Users, permissions and
// scope*, operator row; #1367): the one club it reads, the delivery window and the shape of the delivery counts. The
// command reads one club only, so it needs no system-scope read.
import { DELIVERY_STATUSES, UNCONFIRMED_DAYS, daysBefore, type DeliveryStatus } from './delivery-rules'

/** The delivery rows counted are those written in the last 7 days. */
export const STATUS_DELIVERY_DAYS = 7

export const STATUS_USAGE = 'Usage: mercato web_push status --tenant <tenantId> --org <organizationId>'

export type StatusScope = { tenantId: string; organizationId: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The value of `--name <value>` in `argv`, or null. */
function option(argv: readonly string[], name: string): string | null {
  const index = argv.indexOf(`--${name}`)
  const value = index >= 0 ? argv[index + 1] : undefined
  return value && UUID.test(value) ? value : null
}

/**
 * The club of `web_push status`: `--tenant` and `--org`, both ids, and nothing else on the line; null (refused)
 * otherwise, so the command never runs without a whole scope.
 */
export function statusScope(argv: readonly string[]): StatusScope | null {
  const tenantId = option(argv, 'tenant')
  const organizationId = option(argv, 'org')
  if (!tenantId || !organizationId || argv.length !== 4) return null
  return { tenantId, organizationId }
}

/** The instants the counts split at: subscriptions confirmed before `unconfirmedBefore`, deliveries since `deliveriesSince`. */
export function statusWindows(now: Date): { unconfirmedBefore: Date; deliveriesSince: Date } {
  return {
    unconfirmedBefore: daysBefore(now, UNCONFIRMED_DAYS),
    deliveriesSince: daysBefore(now, STATUS_DELIVERY_DAYS),
  }
}

/** One count per delivery state, every state present (0 when none), from (state, count) rows. */
export function deliveryCounts(
  rows: ReadonlyArray<{ status: string; count: number | string }>,
): Record<DeliveryStatus, number> {
  const counts = Object.fromEntries(DELIVERY_STATUSES.map((status) => [status, 0])) as Record<DeliveryStatus, number>
  for (const row of rows) {
    if ((DELIVERY_STATUSES as readonly string[]).includes(row.status)) {
      counts[row.status as DeliveryStatus] += Number(row.count)
    }
  }
  return counts
}
