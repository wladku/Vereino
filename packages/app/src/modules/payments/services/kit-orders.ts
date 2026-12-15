// `payments.kitOrders` (#1647): a generic, read-only DI service over the orders of one kit order campaign that may be
// handed over now — delivered, submitted and not handed over — with the member each order is for, whether it is paid
// and its lines (product, size or a set's sizes, print name and number). It names no consuming module: a caller
// resolves it as optional (`container.hasRegistration`) and hands a kit over only through the command
// `payments.orders.hand_over`. No prices, payer details or bank data leave it, and it writes nothing.
//
// Scope: the caller passes its trusted club scope (tenant and organization of the request or job, never of a
// payload); every query carries it, so a campaign id of another club finds nothing and answers an empty list. A
// missing scope or malformed input answers an empty list too (fail closed). The mapping is `lib/kit-orders.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { Charge, Order, OrderCampaign, OrderLine, OrderProduct, Payment } from '../data/entities'
import { kitOrdersForHandOver, parseKitOrdersInput, type KitOrdersInput, type KitOrdersResult } from '../lib/kit-orders'
import type { PaymentsScope } from './directory'

export const PAYMENTS_KIT_ORDERS = 'payments.kitOrders' as const

export type {
  KitOrderComponent,
  KitOrderLineView,
  KitOrderView,
  KitOrdersInput,
  KitOrdersResult,
} from '../lib/kit-orders'

export type PaymentsKitOrders = {
  /** The hand-over-ready orders of `input.campaignId` in the caller's club; empty for any other club's campaign. */
  listForHandOver(scope: PaymentsScope, input: KitOrdersInput): Promise<KitOrdersResult>
}

export function createKitOrders(container: AwilixContainer): PaymentsKitOrders {
  return {
    async listForHandOver(scope, rawInput) {
      const campaignId = typeof rawInput?.campaignId === 'string' ? rawInput.campaignId : ''
      const input = parseKitOrdersInput(rawInput)
      if (!input || !scope?.tenantId || !scope?.organizationId) return { campaignId, items: [] }
      const where = { tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null }
      const em = container.resolve<EntityManager>('em').fork()
      const campaign = await em.findOne(OrderCampaign, { ...where, id: input.campaignId }, { fields: ['id', 'status'] })
      if (!campaign) return { campaignId: input.campaignId, items: [] }
      const orders = await em.find(
        Order,
        { ...where, campaignId: campaign.id, status: 'submitted', handedOverAt: null },
        {
          fields: ['id', 'participantPersonId', 'status', 'chargeId', 'printName', 'printNumber', 'handedOverAt'],
          orderBy: { createdAt: 'asc', id: 'asc' },
        },
      )
      if (orders.length === 0) return { campaignId: campaign.id, items: [] }
      const orderIds = orders.map((order) => order.id)
      const chargeIds = orders.map((order) => order.chargeId)
      const [lines, products, charges, payments] = await Promise.all([
        em.find(
          OrderLine,
          { ...where, orderId: { $in: orderIds } },
          { fields: ['id', 'orderId', 'productId', 'size', 'componentSizes'] },
        ),
        em.find(
          OrderProduct,
          // A product removed from the form later keeps naming the lines ordered before, so no `deletedAt` filter.
          { tenantId: scope.tenantId, organizationId: scope.organizationId, campaignId: campaign.id },
          { fields: ['id', 'name', 'kind', 'componentProductIds', 'sort'] },
        ),
        em.find(Charge, { ...where, id: { $in: chargeIds } }, { fields: ['id', 'amount', 'discountAmount'] }),
        em.find(
          Payment,
          { ...where, chargeId: { $in: chargeIds }, isOverpayment: false },
          { fields: ['chargeId', 'amount'] },
        ),
      ])
      return {
        campaignId: campaign.id,
        items: kitOrdersForHandOver({ campaign, orders, lines, products, charges, payments }),
      }
    },
  }
}
