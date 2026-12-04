// The fee tier an entrant claims (open tournaments spec DD-OE10, BR-OE1, BR-OE2, Q-OE07; #1112): `standard`, `member`
// (individual entries only: the guardian states the child is a member of the club) or `partner` (the team's or the
// child's club is on the event's partner list). The organiser confirms or changes the claim on accept (phase 3). Pure.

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
  category: { feeStandard: number; feeMember: number | null; feePartner: number | null },
  tier: FeeTier,
): number {
  if (tier === 'member') return category.feeMember ?? category.feeStandard
  if (tier === 'partner') return category.feePartner ?? category.feeStandard
  return category.feeStandard
}
