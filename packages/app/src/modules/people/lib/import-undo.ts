// The rules of "Undo import" (`people.imports.undo`, #2102; gap analysis round 4, P49): what a committed people import
// created, read from its rows' results (ids only), and why it cannot be undone. The undo removes only what the import
// created — the persons, the family links and the group memberships — and only while none of the created persons has
// anything outside the import; the persons it matched or updated are never touched. One reason stops the whole undo.
import { editedSinceCreated } from '@vereino/core'

/** The part of a committed row the undo reads (`people_import_rows.result` and the membership outcome). */
export type UndoRowInput = {
  rowNo: number
  committedAt?: Date | string | null
  membershipStatus?: string | null
  result?: {
    createdPersonIds?: readonly string[]
    guardianshipIds?: readonly string[]
    membershipId?: string | null
  } | null
}

/** What the import created, with the first row that created each person (the reasons name rows, never names). */
export type UndoTargets = {
  createdPersonIds: string[]
  guardianshipIds: string[]
  membershipIds: string[]
  rowNoByPerson: Map<string, number>
  rowNoByGuardianship: Map<string, number>
  /** The row of each membership the import created, with the participant it was created for. */
  rowNoByMembership: Map<string, number>
}

/** The membership outcome of a row whose participant membership the import created (`lib/import-rules.ts`). */
export const MEMBERSHIP_CREATED_STATUS = 'membership_created'

/**
 * Collects the ids the commit wrote for its committed rows. A membership counts only when the import created it
 * (`membership_created`); one the participant already had (`membership_existed`) is never removed.
 */
export function undoTargets(rows: readonly UndoRowInput[]): UndoTargets {
  const persons = new Set<string>()
  const guardianships = new Set<string>()
  const memberships = new Set<string>()
  const rowNoByPerson = new Map<string, number>()
  const rowNoByGuardianship = new Map<string, number>()
  const rowNoByMembership = new Map<string, number>()
  const ordered = [...rows].sort((left, right) => left.rowNo - right.rowNo)
  for (const row of ordered) {
    if (!row.committedAt || !row.result) continue
    for (const id of row.result.createdPersonIds ?? []) {
      persons.add(id)
      if (!rowNoByPerson.has(id)) rowNoByPerson.set(id, row.rowNo)
    }
    for (const id of row.result.guardianshipIds ?? []) {
      guardianships.add(id)
      if (!rowNoByGuardianship.has(id)) rowNoByGuardianship.set(id, row.rowNo)
    }
    if (row.membershipStatus === MEMBERSHIP_CREATED_STATUS && row.result.membershipId) {
      memberships.add(row.result.membershipId)
      if (!rowNoByMembership.has(row.result.membershipId)) rowNoByMembership.set(row.result.membershipId, row.rowNo)
    }
  }
  return {
    createdPersonIds: [...persons],
    guardianshipIds: [...guardianships],
    membershipIds: [...memberships],
    rowNoByPerson,
    rowNoByGuardianship,
    rowNoByMembership,
  }
}

/** Why one created person (or the import as a whole) stops the undo. */
export type UndoReasonCode =
  | 'purged'
  | 'account'
  | 'role_assignments'
  | 'departure_requests'
  | 'guardianships'
  | 'guardianship_changed'
  | 'consents'
  | 'other_import'
  | 'membership_in_use'
  | 'other_memberships'
  | 'history'

export type UndoReason = {
  code: UndoReasonCode
  /** The created person the reason is about; absent for `purged`. */
  personId?: string
  /** The row that created the person. */
  rowNo?: number
  /** The module that reports the history (`history` only). */
  module?: string
}

/** What the undo found about one created person, outside the import. */
export type CreatedPersonFacts = {
  personId: string
  hasAccount: boolean
  roleAssignments: number
  departureRequests: number
  /** Live family links of the person the import did not create. */
  otherGuardianships: number
  /** A family link of the import touching the person that was changed since (consents, an end date or an edit). */
  changedImportGuardianship: boolean
  consentEvents: number
  /** Another committed import wrote the person too (matched or updated them). */
  inOtherImport: boolean
  /** A membership the import created for the person was used or edited since (`groups`). */
  membershipInUse: boolean
  /** The person has a group membership the import did not create, now or ever. */
  otherMemberships: boolean
  /** The other modules that report history of the person, in the contributor order. */
  modulesWithHistory: readonly string[]
}

/** The most reasons a refusal lists (the UI says how many more there are). */
export const UNDO_REASONS_LIMIT = 50

/**
 * Every reason, in row order and then in a fixed order per person, then the reasons about what the import created for
 * persons it only matched (`matched`: a changed family link between two of them, a used membership of one); empty =
 * the undo may run. A purged import (its rows are gone) is refused on its own.
 */
export function undoReasons(
  facts: readonly CreatedPersonFacts[],
  rowNoByPerson: ReadonlyMap<string, number>,
  purged: boolean,
  matched: readonly UndoReason[] = [],
): UndoReason[] {
  if (purged) return [{ code: 'purged' }]
  const rowNo = (personId: string) => rowNoByPerson.get(personId) ?? 0
  const ordered = [...facts].sort((left, right) => rowNo(left.personId) - rowNo(right.personId))
  const reasons: UndoReason[] = []
  for (const person of ordered) {
    const about = { personId: person.personId, rowNo: rowNo(person.personId) }
    const flags: [boolean, UndoReasonCode][] = [
      [person.hasAccount, 'account'],
      [person.roleAssignments > 0, 'role_assignments'],
      [person.departureRequests > 0, 'departure_requests'],
      [person.otherGuardianships > 0, 'guardianships'],
      [person.changedImportGuardianship, 'guardianship_changed'],
      [person.consentEvents > 0, 'consents'],
      [person.inOtherImport, 'other_import'],
      [person.membershipInUse, 'membership_in_use'],
      [person.otherMemberships, 'other_memberships'],
    ]
    for (const [applies, code] of flags) if (applies) reasons.push({ code, ...about })
    for (const moduleId of person.modulesWithHistory) reasons.push({ code: 'history', ...about, module: moduleId })
  }
  const reasonRow = (reason: UndoReason) => reason.rowNo ?? 0
  reasons.push(...[...matched].sort((left, right) => reasonRow(left) - reasonRow(right)))
  return reasons
}

/**
 * A live family link of the import is changed when it holds consents, has an end date or was edited since (relation,
 * primary payer, start): the import writes none of these later, so someone decided something on it. A link removed
 * since (the undo of its own entry) is simply gone.
 */
export function importGuardianshipChanged(row: {
  consents?: Record<string, unknown> | null
  validTo?: string | null
  createdAt?: Date | null
  updatedAt?: Date | null
}): boolean {
  return Boolean(row.validTo) || Object.keys(row.consents ?? {}).length > 0 || editedSinceCreated(row)
}
