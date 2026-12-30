/**
 * How far a row's version may lie after its creation and still be the version its creating command wrote: both stamps
 * are taken in that command, milliseconds apart, and nothing writes the row again unless someone edits it.
 */
export const EDIT_TOLERANCE_MS = 1000

/** A row edited after the command that created it (its `updated_at` lies more than the tolerance after `created_at`). */
export function editedSinceCreated(row: { createdAt?: Date | null; updatedAt?: Date | null }): boolean {
  if (!row.createdAt || !row.updatedAt) return false
  return row.updatedAt.getTime() - row.createdAt.getTime() > EDIT_TOLERANCE_MS
}
