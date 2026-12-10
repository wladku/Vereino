// The staging pilot mark and the usage groups (operator usage statistics spec *Rules* → Staging pilot, Watched row,
// Group, Not counted; DD-US11, REQ-US06; #1396). The mark is for a not counted row on a non-production instance; it
// never changes `counted`, dates, status moves, reminders or the lapse rule.
import type { PilotStatus } from './status'

/** Why a mark is refused, or null when it is allowed (409 `staging_pilot_not_allowed`). */
export function stagingPilotRefusal(row: { counted: boolean }, production: boolean): 'counted' | 'production' | null {
  if (production) return 'production'
  if (row.counted) return 'counted'
  return null
}

/** A watched row gets the full statistics: a counted row, or a staging pilot. */
export function isWatched(row: { counted: boolean; stagingPilot: boolean }): boolean {
  return row.counted || row.stagingPilot
}

export const STAGING_PILOT_GROUP = 'staging_pilot'

/** The group a row is listed under: its register status, `staging_pilot`, or `not_counted` (its own tab). */
export type UsageGroup = PilotStatus | typeof STAGING_PILOT_GROUP | 'not_counted'

export function usageGroup(row: { counted: boolean; stagingPilot: boolean; status: PilotStatus }): UsageGroup {
  if (row.counted) return row.status
  return row.stagingPilot ? STAGING_PILOT_GROUP : 'not_counted'
}
