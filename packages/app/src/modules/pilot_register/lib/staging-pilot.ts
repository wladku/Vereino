// The staging pilot mark (operator usage statistics spec *Rules* → Staging pilot; DD-US11, REQ-US06; #1396). The mark
// is for a not counted row on a non-production instance; it never changes `counted`, dates, status moves, reminders or
// the lapse rule. The usage groups that read it belong to the Enterprise module `usage_statistics` since #1750.

/** Why a mark is refused, or null when it is allowed (409 `staging_pilot_not_allowed`). */
export function stagingPilotRefusal(row: { counted: boolean }, production: boolean): 'counted' | 'production' | null {
  if (production) return 'production'
  if (row.counted) return 'counted'
  return null
}
