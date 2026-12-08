// "Delete account" (Google Play spec DD-GP06, REQ-GP06, J-GP03; E40-S03 #1192): the member closes their own login in
// this club. Pure: the typed confirmation, the blockers read before the deletion and what the page may offer.

/** The phrases that confirm the deletion: the Polish one shown on the page and its English twin (spec *API* row). */
export const ACCOUNT_DELETE_PHRASES = ['USUŃ', 'DELETE'] as const

/** Whether `typed` is one of the confirmation phrases (surrounding spaces ignored, letter case kept). */
export function isAccountDeletePhrase(typed: unknown): boolean {
  if (typeof typed !== 'string') return false
  const trimmed = typed.trim()
  return ACCOUNT_DELETE_PHRASES.some((phrase) => phrase === trimmed)
}

/**
 * What refuses the deletion: the club's last active administrator (422 `last_club_admin`) and cash of a cash handover
 * the person still holds (409 `account_delete_blocked` with `blockers`).
 */
export type AccountDeleteBlocker = 'last_club_admin' | 'cash_held'

/** The blockers in a fixed order, without duplicates, from the facts read in the club's scope. */
export function accountDeleteBlockers(facts: { lastClubAdmin: boolean; cashHeld: boolean }): AccountDeleteBlocker[] {
  const blockers: AccountDeleteBlocker[] = []
  if (facts.lastClubAdmin) blockers.push('last_club_admin')
  if (facts.cashHeld) blockers.push('cash_held')
  return blockers
}

/** What `GET /api/people/me/account` answers: whether the page shows the form and which choices it offers. */
export type AccountDeletionView = {
  canDelete: boolean
  blockers: AccountDeleteBlocker[]
  isMinor: boolean
  canRequestErasure: boolean
  hasSocialLinks: boolean
}

/** The view from the blockers, the person's age and the social links: a minor may delete, never with the tick. */
export function accountDeletionView(input: {
  blockers: readonly AccountDeleteBlocker[]
  adult: boolean
  socialLinkCount: number
}): AccountDeletionView {
  return {
    canDelete: input.blockers.length === 0,
    blockers: [...input.blockers],
    isMinor: !input.adult,
    canRequestErasure: input.adult,
    hasSocialLinks: input.socialLinkCount > 0,
  }
}

/** The erasure request a deletion files: only when ticked and only for an adult (DD-GP06). */
export function erasureRequested(requested: boolean, adult: boolean): boolean {
  return requested && adult
}
