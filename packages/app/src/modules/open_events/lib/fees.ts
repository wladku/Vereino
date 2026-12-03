// The fee tier an entrant claims (open tournaments spec DD-OE10, BR-OE1, BR-OE2, Q-OE07; #1112): `standard`, `member`
// (individual entries only: the guardian states the child is a member of the club) or `partner` (the team's or the
// child's club is on the event's partner list). The organiser confirms or changes the claim on accept.
//
// Phase 3 (DD-OE09, BR-OE7, BR-OE8, Q-OE06; #1113): the fee of an accepted entry is a `payments` charge; the entry
// keeps the confirmed tier, the amount and a cached fee state. Pure and client-safe.
import { isClosedState } from './states'

export const FEE_TIERS = ['standard', 'member', 'partner'] as const

export type FeeTier = (typeof FEE_TIERS)[number]

export type TierClaimProblem = 'fee_tier_invalid' | 'partner_club_invalid'

/**
 * The problem of a claim, or null: a team claims `standard` or `partner`; a `partner` claim names a club of the event's
 * partner list; any other tier names none.
 */
export function tierClaimProblem(
  kind: 'team' | 'individual',
  claim: { tier: FeeTier; partnerClubId: string | null },
  partnerClubIds: readonly string[],
): TierClaimProblem | null {
  if (claim.tier === 'member' && kind === 'team') return 'fee_tier_invalid'
  if (claim.tier === 'partner') {
    return claim.partnerClubId && partnerClubIds.includes(claim.partnerClubId) ? null : 'partner_club_invalid'
  }
  return claim.partnerClubId ? 'partner_club_invalid' : null
}

/** The category's fee for a tier, in minor units; a tier without its own fee falls back to the standard fee. */
export function feeForTier(
  category: { feeStandard: number; feeMember?: number | null; feePartner?: number | null },
  tier: FeeTier,
): number {
  if (tier === 'member') return category.feeMember ?? category.feeStandard
  if (tier === 'partner') return category.feePartner ?? category.feeStandard
  return category.feeStandard
}

/** The cached state of an entry's fee: no fee, a charge to pay, paid, or the charge cancelled (DD-OE09). */
export const FEE_STATES = ['none', 'due', 'paid', 'cancelled'] as const

export type FeeState = (typeof FEE_STATES)[number]

/** The tier the organiser may confirm on accept: `member` only for an individual entry (DD-OE10). */
export function confirmedTierProblem(kind: 'team' | 'individual', tier: FeeTier): 'fee_tier_invalid' | null {
  return tier === 'member' && kind === 'team' ? 'fee_tier_invalid' : null
}

/** BR-OE7: the fee fixed at acceptance; a fee of 0 creates no charge, so nothing is due. */
export function acceptedFee(
  category: { feeStandard: number; feeMember?: number | null; feePartner?: number | null },
  tier: FeeTier,
): { amount: number; state: 'none' | 'due' } {
  const amount = feeForTier(category, tier)
  return { amount, state: amount > 0 ? 'due' : 'none' }
}

/**
 * Whether closing an accepted entry cancels its charge (DD-OE09, BR-OE8): a cancelled event always does; a withdrawal
 * does until the sign-up deadline, after which the charge stays open for the organiser to cancel by hand.
 */
export function closingCancelsCharge(
  reason: 'withdrawn' | 'event_cancelled',
  signupClosesAt: Date | null,
  now: Date,
): boolean {
  if (reason === 'event_cancelled') return true
  return !signupClosesAt || now < signupClosesAt
}

/**
 * The fee state once `payments` answered a cancellation: a due fee becomes `cancelled` when its charge was cancelled
 * and stays `due` when it was kept; no fee, a paid one and a cancelled one never change (a paid charge stays as it is).
 */
export function feeStateOnClose(current: FeeState, outcome: 'cancelled' | 'kept'): FeeState {
  return current === 'due' && outcome === 'cancelled' ? 'cancelled' : current
}

/** The organiser records a payment only while the fee is due on a charge (409 `fee_not_due` otherwise). */
export function feeRecordable(entry: { feeState: FeeState; chargeId: string | null }): boolean {
  return entry.feeState === 'due' && entry.chargeId !== null
}

/** BR-OE8: the organiser cancels by hand only the due fee of a closed entry (a withdrawal after the deadline). */
export function feeCancellable(entry: { state: string; feeState: FeeState; chargeId: string | null }): boolean {
  return feeRecordable(entry) && isClosedState(entry.state)
}

/** "Paid fees of cancelled entries" (DD-OE09): a closed entry whose fee was paid — a refund is the treasurer's. */
export function paidAfterClose(entry: { state: string; feeState: FeeState }): boolean {
  return entry.feeState === 'paid' && isClosedState(entry.state)
}

/**
 * The fee state a charge status shows (the cache refreshed on read): paid, cancelled or forfeited, or still due;
 * the cached state when the charge is unknown (no `payments`, or no charge).
 */
export function feeStateOfCharge(status: string | undefined, cached: FeeState): FeeState {
  if (status === 'paid') return 'paid'
  if (status === 'cancelled' || status === 'forfeited') return 'cancelled'
  if (status === 'open' || status === 'partially_paid') return 'due'
  return cached
}

/**
 * The payer of an entry's charge (DD-OE09): a team and its club, or the guardian for an individual entry — never the
 * child's name.
 */
export function feePayerLabel(entry: {
  kind: 'team' | 'individual'
  teamName?: string | null
  clubName?: string | null
  contactFirstName: string
  contactLastName: string
}): string {
  if (entry.kind === 'team') {
    return entry.clubName ? `${entry.teamName ?? ''} (${entry.clubName})`.trim() : (entry.teamName ?? '')
  }
  return `${entry.contactFirstName} ${entry.contactLastName}`.trim()
}

/** The charge's due date: the event's first day in the club's calendar, never before the club's today. */
export function feeDueDate(eventStartDay: string | null, today: string): string {
  return eventStartDay && eventStartDay > today ? eventStartDay : today
}

/** Minor units as money in a language ("150,00 zł"); a plain amount for a currency code `Intl` does not know. */
export function formatFee(minor: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(minor / 100)
  } catch {
    return `${(minor / 100).toFixed(2)} ${currency}`
  }
}
