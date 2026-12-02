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
