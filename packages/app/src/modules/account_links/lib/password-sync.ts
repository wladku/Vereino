// The password sync rules (guardian account spec phase 2, DD-GA06, BR-GA8; #1140). Each club user keeps its own
// password hash; a change of the person's own password is copied into the person's other linked club accounts.
//
// Bookkeeping on each membership row: `password_synced_at` holds the time of the person's own change whose hash that
// club's user carries, and `password_fingerprint` the SHA-256 of that hash. The club where the person changed it gets
// both first (the source); each other club gets them once the copy succeeded. A row older than the newest row of its
// account is pending, and the daily club job retries it. A copy is made only while the source user's hash still has
// the fingerprint: a staff reset or e-mail reset at the source afterwards is never copied (no credential delegation,
// DD-GA06). The source is marked only while the user is unchanged since the change answered (`changedAt`), so a write
// in between is never taken for the person's own.
import { createHash } from 'node:crypto'

/** A row's sync state: its id and the time of the own change its club user carries (null: none since the link). */
export type SyncState = { id: string; passwordSyncedAt: Date | null }

/** The row whose club holds the newest own change of the account, or null when nobody changed it since linking. */
export function syncSource<T extends SyncState>(rows: readonly T[]): T | null {
  let source: T | null = null
  for (const row of rows) {
    if (!row.passwordSyncedAt) continue
    if (!source?.passwordSyncedAt || row.passwordSyncedAt.getTime() > source.passwordSyncedAt.getTime()) source = row
  }
  return source
}

/** Whether `target` still lacks the own change of `source` (BR-GA8: the profile names it, the club job retries it). */
export function syncPending(target: SyncState, source: SyncState | null): boolean {
  if (!source?.passwordSyncedAt || source.id === target.id) return false
  return !target.passwordSyncedAt || target.passwordSyncedAt.getTime() < source.passwordSyncedAt.getTime()
}

/**
 * Whether nothing wrote the user after the own change answered at `changedAt` (checked once, when the change is
 * announced; a user without an update time was never written after its creation).
 */
export function sourceUnchangedSince(userUpdatedAt: Date | null | undefined, changedAt: Date): boolean {
  return !userUpdatedAt || userUpdatedAt.getTime() <= changedAt.getTime()
}

/** A valid time from the event payload's `changedAt` (ISO), or null. */
export function changedAtOf(value: unknown): Date | null {
  if (typeof value !== 'string' || value.length === 0) return null
  const time = new Date(value)
  return Number.isNaN(time.getTime()) ? null : time
}

/** The fingerprint of a password hash: its SHA-256 (hex). Never the hash itself. */
export function passwordFingerprint(passwordHash: string): string {
  return createHash('sha256').update(passwordHash).digest('hex')
}

/** Whether the source user's current hash is still the one of the own change (`fingerprint`). */
export function sourceStillOwn(
  passwordHash: string | null | undefined,
  fingerprint: string | null | undefined,
): boolean {
  return Boolean(passwordHash && fingerprint && passwordFingerprint(passwordHash) === fingerprint)
}

/**
 * Whether the two club users still sign in with the same e-mail (DD-GA06, #1222): the link required equal e-mail
 * hashes (BR-GA5), and a password is copied only while they still are equal, so a changed login e-mail on either side
 * ends the sync until both match again.
 */
export function sameLoginEmail(
  sourceEmailHash: string | null | undefined,
  targetEmailHash: string | null | undefined,
): boolean {
  return Boolean(sourceEmailHash && targetEmailHash && sourceEmailHash === targetEmailHash)
}
