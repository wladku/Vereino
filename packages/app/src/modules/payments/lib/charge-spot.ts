// The per-charge injection spot of the member's payments page (#2122): one spot on each charge of `/club/payments`
// (a card still to pay and a row of the paid history), so any module can show a short note next to a charge without
// `payments` knowing what it is. Without a registered widget the spot renders nothing.

/** The spot of one charge on `/club/payments`. */
export const CLUB_PAYMENTS_CHARGE_SPOT = 'vereino:club:payments:charge'

/**
 * What a charge widget receives: the charge's id and the group of the fee it was issued for (null for a charge
 * without a group: a manual charge, an order, an event entry, or a fee of no group). Ids only, never a name or an
 * amount.
 */
export type ChargeSpotContext = { chargeId: string; groupId: string | null }

/** The context of the charge spot for one charge of the member's list; it copies the two ids and nothing else. */
export function chargeSpotContext(charge: { id: string; groupId?: string | null }): ChargeSpotContext {
  return { chargeId: charge.id, groupId: charge.groupId ?? null }
}
