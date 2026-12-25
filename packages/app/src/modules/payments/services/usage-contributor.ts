// `clubUsageCounts.payments` (operator usage statistics spec *Proposed Solution* point 4, *Metric catalogue*,
// DD-US02; #1396): the event metrics of one club day that `payments` owns, which `pilot_register`'s daily club job
// reads with `hasRegistration` in the club's scope. Only integers leave `payments`: no id, no amount.
//
// - `charges.issued`: charges created during the club day, any source type, not cancelled, not deleted;
// - `payments.recorded`: payments created during the club day, any method, with a positive amount, that are neither a
//   reversing entry nor an overpayment, and that no live reversing entry names (not reversed);
// - `adoption.charges.total` / `adoption.payments.total` (rolling, #1951): the same charges and payments, created
//   before the end of the club day.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { ClubUsageCountsContributor, UsageClubScope, UsageCounts } from '@vereino/core'
import { Charge } from '../data/entities'

/** The payments not reversed (see above) created in the window (`from` left out: since the club's start). */
async function recordedPayments(
  em: EntityManager,
  scope: UsageClubScope,
  window: { from?: Date; to: Date },
): Promise<number> {
  const rows = await em.execute<Array<{ count: number | string }>>(
    `select count(*) as count
       from payments_payments p
      where p.tenant_id = ? and p.organization_id = ?
        and p.deleted_at is null
        and (?::timestamptz is null or p.created_at >= ?) and p.created_at < ?
        and p.amount > 0
        and p.reverses_payment_id is null
        and p.is_overpayment = false
        and not exists (
          select 1
            from payments_payments r
           where r.tenant_id = p.tenant_id and r.organization_id = p.organization_id
             and r.reverses_payment_id = p.id
             and r.deleted_at is null
        )`,
    [scope.tenantId, scope.organizationId, window.from ?? null, window.from ?? null, window.to],
  )
  return Number(rows[0]?.count ?? 0)
}

function chargeCount(em: EntityManager, scope: UsageClubScope, createdAt: { $lt: Date; $gte?: Date }) {
  return em.count(Charge, {
    tenantId: scope.tenantId,
    organizationId: scope.organizationId,
    deletedAt: null,
    status: { $ne: 'cancelled' },
    createdAt,
  })
}

export const paymentsUsageContributor: ClubUsageCountsContributor<EntityManager> = {
  async count(em, scope, request) {
    const counts: UsageCounts = {
      'charges.issued': await chargeCount(em, scope, { $gte: request.from, $lt: request.to }),
      'payments.recorded': await recordedPayments(em, scope, { from: request.from, to: request.to }),
    }
    if (request.rolling) {
      counts['adoption.charges.total'] = await chargeCount(em, scope, { $lt: request.to })
      counts['adoption.payments.total'] = await recordedPayments(em, scope, { to: request.to })
    }
    return counts
  },
}
