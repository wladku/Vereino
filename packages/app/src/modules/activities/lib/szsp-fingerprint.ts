// The fingerprints behind "changed since marked" (SZSP copy view spec DD-SZ07, DD-SZ08; #1020): when a coach ticks a
// session as planned in SZSP, the view's values are hashed and stored with the mark; the view recomputes the hash on
// the mark's own version and flags the session when they differ. Versioned, so phase 2 can add the type and subtype
// (`v2:`) without flagging every session marked in phase 1. Server only (`node:crypto`).
import { createHash } from 'node:crypto'

/** The values of a session as the view shows them for SZSP (phase 1: no PZPN type yet). */
export type SzspPlannedFields = {
  /** `YYYY-MM-DD` in the club zone. */
  date: string
  /** `HH:mm` in the club zone. */
  start: string
  end: string
  place: string | null
  topic: string
  /** A cancelled session (`pzpnScheduleStatus`); the raw planned → done change is not part of it. */
  cancelled: boolean
}

export const SZSP_FINGERPRINT_VERSION = 'v1'

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

/** `v1:` + SHA-256 of date, start, end, place, topic and the cancellation, joined by a unit separator. */
export function szspPlannedFingerprint(fields: SzspPlannedFields): string {
  const parts = [fields.date, fields.start, fields.end, fields.place ?? '', fields.topic, fields.cancelled ? '1' : '0']
  return `${SZSP_FINGERPRINT_VERSION}:${sha256(parts.join('\u001f'))}`
}

/**
 * Whether a stored mark no longer matches the session: compared on the stored fingerprint's own version; a version
 * this code does not know counts as changed, so the coach checks the session again.
 */
export function szspPlannedChanged(stored: string, fields: SzspPlannedFields): boolean {
  if (!stored.startsWith(`${SZSP_FINGERPRINT_VERSION}:`)) return true
  return stored !== szspPlannedFingerprint(fields)
}

/** One player's SZSP status as the view shows it; null while the player is not marked. */
export type SzspCopiedEntry = { personId: string; status: string | null }

/**
 * The "copied to SZSP" fingerprint (DD-SZ07; #1022): `v1:` + SHA-256 of the `personId:status` pairs sorted by person,
 * so the order of the list and the names never matter, only who has which status.
 */
export function szspCopiedFingerprint(entries: readonly SzspCopiedEntry[]): string {
  const pairs = entries.map((entry) => `${entry.personId}:${entry.status ?? ''}`).sort()
  return `${SZSP_FINGERPRINT_VERSION}:${sha256(pairs.join('\u001f'))}`
}

/** Whether the attendance changed since it was ticked as copied; an unknown version counts as changed. */
export function szspCopiedChanged(stored: string, entries: readonly SzspCopiedEntry[]): boolean {
  if (!stored.startsWith(`${SZSP_FINGERPRINT_VERSION}:`)) return true
  return stored !== szspCopiedFingerprint(entries)
}

/** The idempotency key of one recipient's lock digest (DD-SZ10): the person and a hash of the sorted session ids. */
export function szspLockReminderKey(personId: string, occurrenceIds: readonly string[]): string {
  return `szsp-lock:${personId}:${sha256([...occurrenceIds].sort().join(',')).slice(0, 32)}`
}

/** The idempotency key of one recipient's outline digest (DD-SZ10; #1023), built like the lock key. */
export function szspOutlineReminderKey(personId: string, occurrenceIds: readonly string[]): string {
  return `szsp-outline:${personId}:${sha256([...occurrenceIds].sort().join(',')).slice(0, 32)}`
}
