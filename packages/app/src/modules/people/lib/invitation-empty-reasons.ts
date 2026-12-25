// Why an invitation list on the phone is empty (#1900, finding M5 of the E53/E54 walkthrough, PR #1887): the counter
// card on `/club/invitations` and the coordinator's bulk sheet name the reason the data already returned to this caller
// supports, with one next step, and say plainly when the reason is not known. Pure: it reads only the counter rows
// (`GET /api/people/invitations/summary`) and the plan's counts (`GET /api/people/invitations/bulk`) the caller has
// already received, and returns a reason key, never a name or a number (IL-D03 unchanged).
import type { FamiliesJoinedRow } from './families-joined'

/**
 * Why the counter card has no family. The counter builds its rows from the participants of the groups in reach, so a
 * group without participants reads no row: "no group in reach" and "groups without participants" look the same, and
 * one reason, `no_families`, names both without guessing which.
 */
export type CounterEmptyReason = 'no_families'

/** The reason of an empty counter, or `null` when at least one family counts. */
export function counterEmptyReason(rows: readonly Pick<FamiliesJoinedRow, 'families'>[]): CounterEmptyReason | null {
  return rows.some((row) => row.families > 0) ? null : 'no_families'
}

/** The plan's counts as the bulk preview returns them. */
export type BulkPlanCounts = {
  toInvite: number
  invited: number
  joined: number
  blocked: number
  noEmail: number
  noBirthDate: number
  belowAge: number
  sharedEmail: number
}

/** The selection of the sheet: one group, one section, or every group of the caller's reach. */
export type BulkSelection = { groupId?: string; sectionId?: string }

/** Why the coordinator's sheet has nobody to invite. */
export type BulkEmptyReason =
  'held_by_office' | 'no_participants' | 'needs_office' | 'all_joined' | 'all_invited' | 'invited_or_joined' | 'unknown'

/**
 * The families of the selection by the counter rows, or `null` while the rows are not known (loading or failed): then
 * the sheet does not claim that the selection has no participant.
 */
export function familiesInSelection(
  rows: readonly Pick<FamiliesJoinedRow, 'groupId' | 'sectionId' | 'families'>[] | null,
  selection: BulkSelection,
): number | null {
  if (rows === null) return null
  let families = 0
  for (const row of rows) {
    if (selection.groupId && row.groupId !== selection.groupId) continue
    if (selection.sectionId && row.sectionId !== selection.sectionId) continue
    families += row.families
  }
  return families
}

/**
 * The reason of an empty plan, or `null` when somebody can be invited. In order: every guardian of the selection is
 * left to the club office under IL-D03 (`heldForAdministrator` above 0 and every other count 0, #1934: the sheet's own
 * line already names that number, so the reason is known); no participant in the selection (by
 * the counter rows); some guardians blocked by their data (no e-mail, no birth date, below the club's account age, a
 * shared address), which only the club office fixes; everyone joined (a blocked account counts as joined, as in the
 * sheet's grid); everyone invited; both. Anything else — a selection whose guardians the coordinator may not invite
 * (IL-D03) while the plan's held count is not known, or rows not loaded — is `unknown`: the plan does not say why, so
 * the text does not guess.
 */
export function bulkEmptyReason(
  counts: BulkPlanCounts,
  families: number | null,
  heldForAdministrator = 0,
): BulkEmptyReason | null {
  if (counts.toInvite > 0) return null
  if (heldForAdministrator > 0 && Object.values(counts).every((count) => count === 0)) return 'held_by_office'
  if (families === 0) return 'no_participants'
  if (counts.noEmail + counts.noBirthDate + counts.belowAge + counts.sharedEmail > 0) return 'needs_office'
  const joined = counts.joined + counts.blocked
  if (joined > 0 && counts.invited > 0) return 'invited_or_joined'
  if (joined > 0) return 'all_joined'
  if (counts.invited > 0) return 'all_invited'
  return 'unknown'
}

/** The tabs of the panel page that list guardians held back by their data (#1985). */
export type BulkDataTab = 'noEmail' | 'noBirthDate' | 'sharedEmail'

/**
 * Why the administrator's panel page (`/backend/people/invitations`) has nobody to invite (#1985). The administrator
 * is the club office, so nothing is held for anybody else, and the plan's counts cover every guardian of the
 * selection: no guardian at all in the counts means no participant with a guardian in the selection.
 */
export function panelEmptyReason(counts: BulkPlanCounts): BulkEmptyReason | null {
  const guardians = Object.values(counts).reduce((sum, count) => sum + count, 0)
  return bulkEmptyReason(counts, guardians)
}

/**
 * The first tab that lists guardians held back by their data, in the page's tab order (the "no birth date" tab also
 * lists the guardians below the account age), or `null` when no guardian is held back.
 */
export function firstDataTab(counts: BulkPlanCounts): BulkDataTab | null {
  if (counts.noEmail > 0) return 'noEmail'
  if (counts.noBirthDate + counts.belowAge > 0) return 'noBirthDate'
  if (counts.sharedEmail > 0) return 'sharedEmail'
  return null
}
