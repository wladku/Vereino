// The kit orders a club may hand over now (#1647): the pure mapping behind the generic DI read service
// `payments.kitOrders` (`services/kit-orders.ts`). An optional module that helps staff hand out kit reads, per order of
// one campaign, the member it is for, whether it is paid, and its lines with sizes and print fields; it never reads
// prices, payer details or bank data, and it hands a kit over only through `payments.orders.hand_over`. Nothing here
// reads the database.
import { amountDueOf, paidTotal, remainingOf } from './charge-ledger'
import { HAND_OVER_STATUSES } from './group-charges'
import type { CampaignStatus, OrderStatus, ProductKind } from './order-campaigns'

/** The only filter of `payments.kitOrders` for now: delivered orders not yet handed over. */
export const KIT_ORDER_FILTERS = ['delivered'] as const
export type KitOrderFilter = (typeof KIT_ORDER_FILTERS)[number]

export type KitOrdersInput = { campaignId: string; status?: KitOrderFilter }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The input of `payments.kitOrders`, or null when it names no campaign (not a uuid) or an unsupported filter: the
 * service then answers an empty list instead of reaching the database. A payload never carries the scope.
 */
export function parseKitOrdersInput(raw: unknown): Required<KitOrdersInput> | null {
  if (!raw || typeof raw !== 'object') return null
  const { campaignId, status } = raw as Record<string, unknown>
  if (typeof campaignId !== 'string' || !UUID.test(campaignId)) return null
  if (status !== undefined && !KIT_ORDER_FILTERS.includes(status as KitOrderFilter)) return null
  return { campaignId: campaignId.toLowerCase(), status: 'delivered' }
}

/** One product of a set line and the size chosen for it. */
export type KitOrderComponent = { productId: string; productName: string; size: string | null }

export type KitOrderLineView = {
  lineId: string
  productId: string
  productName: string
  /** The size of a single product; null for a product without a size and for a set (see `components`). */
  size: string | null
  /** A set's products with their sizes, in the form's product order; empty for a single product. */
  components: KitOrderComponent[]
  /** The order's print name and number, repeated on each of its lines. */
  printName: string | null
  printNumber: number | null
  /** One unit per line: an order holds each product or set once. */
  quantity: number
}

export type KitOrderView = {
  orderId: string
  /** The member the order is for (`participant_person_id`). */
  personId: string
  /** Nothing remains to pay on the order's charge — the rule `payments.orders.hand_over` warns about. */
  paid: boolean
  /** ISO time of the hand-over; always null in the `delivered` filter, which leaves handed-over orders out. */
  handedOverAt: string | null
  lines: KitOrderLineView[]
}

export type KitOrdersResult = { campaignId: string; items: KitOrderView[] }

export type KitCampaignRow = { id: string; status: CampaignStatus }
export type KitOrderRow = {
  id: string
  participantPersonId: string
  status: OrderStatus
  chargeId: string
  printName?: string | null
  printNumber?: number | null
  handedOverAt?: Date | null
}
export type KitOrderLineRow = {
  id: string
  orderId: string
  productId: string
  size?: string | null
  componentSizes?: Readonly<Record<string, string>> | null
}
export type KitProductRow = {
  id: string
  name: string
  kind: ProductKind
  componentProductIds: readonly string[]
  sort: number
}
export type KitChargeRow = { id: string; amount: number; discountAmount: number }
/** A payment of an order's charge; overpayments are left out by the caller, as `payments.orders.hand_over` does. */
export type KitPaymentRow = { chargeId: string; amount: number }

export type KitOrdersSource = {
  campaign: KitCampaignRow | null
  orders: readonly KitOrderRow[]
  lines: readonly KitOrderLineRow[]
  products: readonly KitProductRow[]
  charges: readonly KitChargeRow[]
  payments: readonly KitPaymentRow[]
}

/** The campaign stage and order state in which a kit may be handed over: delivered, submitted, not handed over. */
export function isHandOverReady(campaignStatus: CampaignStatus, order: Pick<KitOrderRow, 'status' | 'handedOverAt'>) {
  return HAND_OVER_STATUSES.includes(campaignStatus) && order.status === 'submitted' && !order.handedOverAt
}

/** Paid as `payments.orders.hand_over` reads it: nothing remains of the charge's amount due (no charge: nothing due). */
export function isOrderPaid(charge: KitChargeRow | undefined, payments: readonly KitPaymentRow[]): boolean {
  if (!charge) return true
  return remainingOf(amountDueOf(charge), paidTotal(payments)) === 0
}

function lineView(
  line: KitOrderLineRow,
  order: KitOrderRow,
  products: ReadonlyMap<string, KitProductRow>,
): KitOrderLineView {
  const product = products.get(line.productId)
  const components: KitOrderComponent[] =
    product?.kind === 'set'
      ? product.componentProductIds.map((id) => ({
          productId: id,
          productName: products.get(id)?.name ?? '',
          size: line.componentSizes?.[id] ?? null,
        }))
      : []
  return {
    lineId: line.id,
    productId: line.productId,
    productName: product?.name ?? '',
    size: line.size ?? null,
    components,
    printName: order.printName ?? null,
    printNumber: order.printNumber ?? null,
    quantity: 1,
  }
}

/**
 * The orders of one campaign that may be handed over now, with their lines in the form's product order: none before
 * the delivery, no cancelled order and no order already handed over. Paid is what remains of the charge, never
 * whether it is overdue.
 */
export function kitOrdersForHandOver(source: KitOrdersSource): KitOrderView[] {
  const { campaign } = source
  if (!campaign) return []
  const products = new Map(source.products.map((product) => [product.id, product]))
  const charges = new Map(source.charges.map((charge) => [charge.id, charge]))
  const paymentsOf = new Map<string, KitPaymentRow[]>()
  for (const payment of source.payments) {
    const list = paymentsOf.get(payment.chargeId) ?? []
    list.push(payment)
    paymentsOf.set(payment.chargeId, list)
  }
  const linesOf = new Map<string, KitOrderLineRow[]>()
  for (const line of source.lines) {
    const list = linesOf.get(line.orderId) ?? []
    list.push(line)
    linesOf.set(line.orderId, list)
  }
  const rank = (line: KitOrderLineRow) => products.get(line.productId)?.sort ?? Number.MAX_SAFE_INTEGER
  return source.orders
    .filter((order) => isHandOverReady(campaign.status, order))
    .map((order) => ({
      orderId: order.id,
      personId: order.participantPersonId,
      paid: isOrderPaid(charges.get(order.chargeId), paymentsOf.get(order.chargeId) ?? []),
      // Handed-over orders are left out above; the field stays for a later filter that includes them.
      handedOverAt: null,
      lines: [...(linesOf.get(order.id) ?? [])]
        .sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))
        .map((line) => lineView(line, order, products)),
    }))
}
