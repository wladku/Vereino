// `payments.chargesOfGroups` (#1860, decision D-067 PC-6): a generic read any module may resolve with
// `hasRegistration` — the open, partially paid and paid fee charges of a set of groups whose due date falls in a period
// (both days included), each with the child's first name and surname, the fee's name, the amount due, the status and,
// for a paid charge, the day, method and external collector type (PC-5) of the payment that settled it
// (`lib/external-collections.ts`). It returns no discount (amount, rule or reason), no payer and no contact data.
// Reads in the scope the caller passes, which must be its trusted scope; a group of another club, a deleted fee or a
// person the club's directory does not name lists nothing.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { Charge, Fee, Payment } from '../data/entities'
import { chargesOfGroupsSchema } from '../data/validators'
import { amountDueOf } from '../lib/charge-ledger'
import {
  GROUP_CHARGE_LIST_STATUSES,
  groupChargeEntries,
  type DuePeriod,
  type GroupChargeEntry,
} from '../lib/external-collections'
import { findPersons, type PaymentsScope } from './directory'

/** The DI token a consumer resolves. */
export const PAYMENTS_CHARGES_OF_GROUPS = 'payments.chargesOfGroups'

export type { DuePeriod, GroupChargeEntry }

export type ChargesOfGroups = {
  /** The listed charges by group, surname, first name and due date. */
  chargesOfGroups(scope: PaymentsScope, groupIds: readonly string[], period: DuePeriod): Promise<GroupChargeEntry[]>
}

function calendarDate(value: unknown): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
}

export function createChargesOfGroups(container: AwilixContainer): ChargesOfGroups {
  return {
    async chargesOfGroups(scope, rawGroupIds, rawPeriod) {
      const { groupIds, period } = chargesOfGroupsSchema.parse({ groupIds: [...rawGroupIds], period: rawPeriod })
      const ids = [...new Set(groupIds)]
      if (ids.length === 0) return []
      const trusted = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const em = container.resolve<EntityManager>('em').fork()
      const fees = await em.find(
        Fee,
        { ...trusted, groupId: { $in: ids }, deletedAt: null },
        { fields: ['id', 'groupId', 'name'] },
      )
      if (fees.length === 0) return []
      const feeById = new Map(fees.map((fee) => [fee.id, fee]))
      // The charge's description is encrypted and never read: the fee's own name is what the list shows.
      const charges = await em.find(
        Charge,
        {
          ...trusted,
          deletedAt: null,
          sourceType: 'fee',
          sourceId: { $in: [...feeById.keys()] },
          personId: { $ne: null },
          status: { $in: [...GROUP_CHARGE_LIST_STATUSES] },
          dueDate: { $gte: period.from, $lte: period.to },
        },
        { fields: ['id', 'sourceId', 'personId', 'amount', 'discountAmount', 'status', 'dueDate'] },
      )
      if (charges.length === 0) return []
      const paidIds = charges.filter((charge) => charge.status === 'paid').map((charge) => charge.id)
      const payments =
        paidIds.length === 0
          ? []
          : await em.find(
              Payment,
              { ...trusted, chargeId: { $in: paidIds }, isOverpayment: false, deletedAt: null },
              {
                fields: [
                  'id',
                  'chargeId',
                  'amount',
                  'method',
                  'paidOn',
                  'createdAt',
                  'reversesPaymentId',
                  'collectorType',
                ],
              },
            )
      const names = await findPersons(
        container,
        trusted,
        charges.map((charge) => charge.personId as string),
        em,
      )
      return groupChargeEntries(
        charges.map((charge) => {
          const fee = feeById.get(charge.sourceId as string) as Fee
          return {
            chargeId: charge.id,
            groupId: fee.groupId as string,
            personId: charge.personId as string,
            feeName: fee.name,
            amountDue: amountDueOf(charge),
            dueDate: calendarDate(charge.dueDate),
            status: charge.status,
            ledger: payments
              .filter((payment) => payment.chargeId === charge.id)
              .map((payment) => ({
                id: payment.id,
                amount: payment.amount,
                method: payment.method,
                paidOn: calendarDate(payment.paidOn),
                createdAt: payment.createdAt.toISOString(),
                reversesPaymentId: payment.reversesPaymentId ?? null,
                collectorType: payment.collectorType ?? null,
              })),
          }
        }),
        names,
        period,
      )
    },
  }
}
