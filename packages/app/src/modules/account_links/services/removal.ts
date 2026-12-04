// Removing rows of accounts (guardian account spec BR-GA4, BR-GA11; Q-GA03 answered by the owner on #1082,
// 2026-12-03: rows leave with the club or the person's departure, and a row left alone is removed; #1139). Shared by the
// club deletion's part beyond the club's tenant, the departure subscriber and the daily cleanup. Each account is locked
// (BR-GA3) and re-read under the lock; every delete runs in the deleted row's own club scope.
import type { EntityManager } from '@mikro-orm/postgresql'
import { deleteMemberships, lockAccount, membershipsOfAccount, type ClubScope } from '../data/queries'
import { rowsToDelete, type MembershipRow } from '../lib/rules'

export type RemovedRow = MembershipRow

/**
 * Removes `leaving` (rows of possibly several accounts) in `em`'s transaction and applies BR-GA4 to what remains of
 * each account. `except` names a club whose rows are not deleted here (the club deletion removes them with the
 * club's tables). Returns the rows deleted, the remaining single rows included.
 */
export async function removeRows(
  em: EntityManager,
  leaving: readonly MembershipRow[],
  options: { except?: ClubScope } = {},
): Promise<RemovedRow[]> {
  const removed: RemovedRow[] = []
  const accounts = [...new Set(leaving.map((row) => row.accountId))].sort()
  for (const accountId of accounts) {
    await lockAccount(em, accountId)
    const rows = await membershipsOfAccount(em, accountId)
    const ids = leaving.filter((row) => row.accountId === accountId).map((row) => row.id)
    const doomed = rowsToDelete(rows, ids).filter((row) => !options.except || row.tenantId !== options.except.tenantId)
    await deleteMemberships(em, doomed)
    removed.push(...doomed)
  }
  return removed
}

/** The rows `removeRows` would delete, without deleting (the dry run of `delete-club`). */
export async function rowsToRemove(
  em: EntityManager,
  leaving: readonly MembershipRow[],
  options: { except?: ClubScope } = {},
): Promise<RemovedRow[]> {
  const result: RemovedRow[] = []
  for (const accountId of [...new Set(leaving.map((row) => row.accountId))].sort()) {
    const rows = await membershipsOfAccount(em, accountId)
    const ids = leaving.filter((row) => row.accountId === accountId).map((row) => row.id)
    result.push(...rowsToDelete(rows, ids).filter((row) => !options.except || row.tenantId !== options.except.tenantId))
  }
  return result
}
