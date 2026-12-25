// `clubMilestones.payments` (#1950): the `first_payment` milestone, the creation time of the club's earliest payment
// (a positive amount, not a reversing entry; reversed and deleted payments included), read in the club's scope. Only
// the instant leaves: no amount, no payer. The rule is in `lib/milestones.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import { asksFor, type ClubMilestonesContributor } from '@vereino/core'
import { Payment } from '../data/entities'
import { paymentsMilestones } from '../lib/milestones'

export const paymentsMilestonesContributor: ClubMilestonesContributor<EntityManager> = {
  async earliest(em, scope, keys) {
    if (!asksFor(keys, 'first_payment')) return {}
    const payments = await em.find(
      Payment,
      { tenantId: scope.tenantId, organizationId: scope.organizationId, amount: { $gt: 0 }, reversesPaymentId: null },
      {
        fields: ['id', 'tenantId', 'organizationId', 'createdAt', 'amount', 'reversesPaymentId'],
        orderBy: { createdAt: 'asc' },
        limit: 1,
      },
    )
    return paymentsMilestones(
      payments.map((row) => ({
        tenantId: row.tenantId,
        organizationId: row.organizationId,
        createdAt: row.createdAt,
        amount: row.amount,
        reversesPaymentId: row.reversesPaymentId ?? null,
      })),
      scope,
      keys,
    )
  },
}
