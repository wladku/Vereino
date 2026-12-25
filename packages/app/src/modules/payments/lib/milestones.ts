// The `payments` milestone of a club's first steps (#1950): `first_payment`, the creation time of the club's earliest
// payment (exact): a positive amount that is not a reversing entry; a payment reversed later or deleted still counts
// (the money arrived). Pure: the contributor reads the candidates, this folds them.
import {
  clubMilestonesOf,
  earliestInScope,
  type ClubMilestoneKey,
  type ClubMilestones,
  type ScopedEvidence,
} from '@vereino/core'

export type PaymentEvidence = ScopedEvidence & {
  createdAt: Date | string
  amount: number
  reversesPaymentId: string | null
}

export function paymentsMilestones(
  payments: readonly PaymentEvidence[],
  scope: { tenantId: string; organizationId: string },
  keys: readonly ClubMilestoneKey[],
): ClubMilestones {
  const credits = payments.filter((row) => row.amount > 0 && row.reversesPaymentId === null)
  return clubMilestonesOf('payments', keys, { first_payment: earliestInScope(credits, scope, (row) => row.createdAt) })
}
