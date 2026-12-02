// The fingerprints behind "changed since marked" (SZSP copy view spec DD-SZ07, DD-SZ08; #1020, #1021): when a coach
// ticks a session as planned in SZSP, the view's values are hashed and stored with the mark; the view recomputes the
// hash on the mark's own version and flags the session when they differ. Versioned: `v1:` (phase 1) hashes date,
// start, end, place, topic and the cancellation; `v2:` (phase 2) adds the SZSP type and subtype as the view shows them,
// so a session marked in phase 1 is still compared on the `v1` fields and is not flagged by the phase 2 release.
// Server only (`node:crypto`).
import { createHash } from 'node:crypto'

/** The values of a session as the view shows them for SZSP. */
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
  /** The SZSP type and subtype labels the view shows (empty when none); `v2` only. */
  type: string
  subtype: string
}

/** The version new marks are written with. */
export const SZSP_FINGERPRINT_VERSION = 'v2'

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function v1Parts(fields: SzspPlannedFields): string[] {
  return [fields.date, fields.start, fields.end, fields.place ?? '', fields.topic, fields.cancelled ? '1' : '0']
}

const VERSIONS: Readonly<Record<string, (fields: SzspPlannedFields) => string[]>> = {
  v1: v1Parts,
  v2: (fields) => [...v1Parts(fields), fields.type, fields.subtype],
}

/** `<version>:` + SHA-256 of the version's fields, joined by a unit separator. */
export function szspPlannedFingerprint(
  fields: SzspPlannedFields,
  version: keyof typeof VERSIONS = SZSP_FINGERPRINT_VERSION,
): string {
  return `${version}:${sha256(VERSIONS[version](fields).join('\u001f'))}`
}

/**
 * Whether a stored mark no longer matches the session: compared on the stored fingerprint's own version; a version
 * this code does not know counts as changed, so the coach checks the session again.
 */
export function szspPlannedChanged(stored: string, fields: SzspPlannedFields): boolean {
  const version = stored.slice(0, stored.indexOf(':'))
  if (!Object.hasOwn(VERSIONS, version)) return true
  return stored !== szspPlannedFingerprint(fields, version)
}
