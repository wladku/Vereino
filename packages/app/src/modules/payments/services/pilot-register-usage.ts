// `pilotRegisterUsage.payments` (operator usage statistics spec *Metric catalogue*, DD-US02; #1400): the charge and
// payment counts of one club day, read in the club's own scope for `pilot_register`'s daily usage step (resolved there
// with `hasRegistration`). Counts only: no amount, no id, no name leaves `payments`.
//
// - `charges.issued`: charges created that day, any source type, not cancelled, not deleted;
// - `payments.recorded`: payments recorded that day, any method (online, cash, transfer), that are not a reversing
//   entry, not the overpayment part of another payment and not reversed since.
import type { EntityManager } from '@mikro-orm/postgresql'
import { usageDayBounds, type PilotRegisterUsageContributor } from '@vereino/core'
import { Charge } from '../data/entities'

export const PAYMENTS_PILOT_REGISTER_USAGE = 'pilotRegisterUsage.payments' as const

export const paymentsUsage: PilotRegisterUsageContributor<EntityManager> = {
  async count(em, scope, request) {
    const { from, to } = usageDayBounds(request.day, request.timeZone)
    const [charges, payments] = await Promise.all([
      em.count(Charge, {
        tenantId: scope.tenantId,
        organizationId: scope.organizationId,
        deletedAt: null,
        status: { $ne: 'cancelled' },
        createdAt: { $gte: from, $lt: to },
      }),
      em.execute<Array<{ count: number | string }>>(
        `select count(*) as count
           from payments_payments p
          where p.tenant_id = ? and p.organization_id = ?
            and p.deleted_at is null
            and p.reverses_payment_id is null
            and p.is_overpayment = false
            and p.created_at >= ? and p.created_at < ?
            and not exists (
              select 1 from payments_payments r
               where r.tenant_id = p.tenant_id and r.organization_id = p.organization_id
                 and r.reverses_payment_id = p.id and r.deleted_at is null
            )`,
        [scope.tenantId, scope.organizationId, from, to],
      ),
    ])
    return { 'charges.issued': charges, 'payments.recorded': Number(payments[0]?.count ?? 0) }
  },
}
