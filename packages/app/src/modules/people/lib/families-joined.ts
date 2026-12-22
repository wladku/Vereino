// The joined counter (family invitations after the import spec phase 2: REQ-FI04, DD-FI06; #1847). Pure: the service
// reads the participants of the groups in the caller's reach, their active guardians, and each one's contact e-mail and
// account state, and decides here how each family counts and what each group's row adds up to.
import type { AccountState } from '@vereino/core'
import { normalizedLogin } from './bulk-invitations'

/** How one family (one participant of a group) counts (DD-FI06). */
export type FamilyStatus = 'joined' | 'invited' | 'not_invited' | 'no_email'

/** A person the family counts by: an active guardian of the participant, or the participant without one. */
export type FamilyContact = { email: string | null; accountState: AccountState }

/**
 * DD-FI06: a family is `joined` when at least one of its contacts has an active account; `invited` when none is
 * active but one is invited; `not_invited` when a contact has a valid e-mail and no account; `no_email` otherwise
 * (no contact, or only contacts without an e-mail or with a blocked account). The contacts are the participant's active
 * guardians, or the participant themself when they have none (an adult counts by the own account).
 */
export function familyStatus(contacts: readonly FamilyContact[]): FamilyStatus {
  if (contacts.some((contact) => contact.accountState === 'active')) return 'joined'
  if (contacts.some((contact) => contact.accountState === 'invited')) return 'invited'
  if (contacts.some((contact) => contact.accountState === 'none' && normalizedLogin(contact.email) !== null)) {
    return 'not_invited'
  }
  return 'no_email'
}

/** One participant of one group with the contacts the family counts by. */
export type GroupFamily = { groupId: string; personId: string; contacts: readonly FamilyContact[] }

/** A group of the caller's reach as the counter names it. */
export type SummaryGroup = { groupId: string; groupName: string; sectionId: string; sectionName: string | null }

/** One row of the counter (`GET /api/people/invitations/summary`). */
export type FamiliesJoinedRow = SummaryGroup & {
  families: number
  joined: number
  invited: number
  notInvited: number
  noEmail: number
}

const STATUS_KEYS = {
  joined: 'joined',
  invited: 'invited',
  not_invited: 'notInvited',
  no_email: 'noEmail',
} as const satisfies Record<FamilyStatus, keyof FamiliesJoinedRow>

/**
 * One row per group, by section name then group name (groups without a section last): each participant of the group
 * counts once, by `familyStatus` of its contacts. A participant listed twice for one group counts once.
 */
export function familiesJoinedSummary(
  groups: readonly SummaryGroup[],
  families: readonly GroupFamily[],
): FamiliesJoinedRow[] {
  const rows = new Map<string, FamiliesJoinedRow>(
    groups.map((group) => [group.groupId, { ...group, families: 0, joined: 0, invited: 0, notInvited: 0, noEmail: 0 }]),
  )
  const seen = new Set<string>()
  for (const family of families) {
    const row = rows.get(family.groupId)
    const key = `${family.groupId}:${family.personId}`
    if (!row || seen.has(key)) continue
    seen.add(key)
    row.families += 1
    row[STATUS_KEYS[familyStatus(family.contacts)]] += 1
  }
  return [...rows.values()].sort(compareSummaryRows)
}

function compareSummaryRows(a: SummaryGroup, b: SummaryGroup): number {
  const withoutSection = (row: SummaryGroup) => (row.sectionName === null ? 1 : 0)
  return (
    withoutSection(a) - withoutSection(b) ||
    (a.sectionName ?? '').localeCompare(b.sectionName ?? '') ||
    a.groupName.localeCompare(b.groupName) ||
    a.groupId.localeCompare(b.groupId)
  )
}

/** The totals of the rows, for the card above the pending list. */
export function familiesJoinedTotals(
  rows: readonly FamiliesJoinedRow[],
): Pick<FamiliesJoinedRow, 'families' | 'joined' | 'invited' | 'notInvited' | 'noEmail'> {
  const totals = { families: 0, joined: 0, invited: 0, notInvited: 0, noEmail: 0 }
  for (const row of rows) {
    totals.families += row.families
    totals.joined += row.joined
    totals.invited += row.invited
    totals.notInvited += row.notInvited
    totals.noEmail += row.noEmail
  }
  return totals
}
