// The message metrics of the operator usage statistics (operator usage statistics spec *Metric catalogue*, DD-US02;
// #1396): an original message counts as written by staff or by a family by the role its author wrote in (R01). Any
// other acting role (`system`, …) counts in neither.
import type { UsageCounts } from '@vereino/core'

/** Staff: the administrator, a coordinator, a coach or an assistant. */
export const STAFF_ACTING_ROLES: readonly string[] = ['club_admin', 'coordinator', 'coach', 'assistant']

/** Family: a guardian, or a participant writing for themselves. */
export const FAMILY_ACTING_ROLES: readonly string[] = ['guardian', 'self', 'participant']

export type ActingRoleSide = 'staff' | 'family' | null

export function actingRoleSide(actingRole: string): ActingRoleSide {
  if (STAFF_ACTING_ROLES.includes(actingRole)) return 'staff'
  if (FAMILY_ACTING_ROLES.includes(actingRole)) return 'family'
  return null
}

/** Folds the message counts per acting role into `messages.staff` and `messages.family`. */
export function foldMessageCounts(rows: readonly { actingRole: string; count: number }[]): UsageCounts {
  let staff = 0
  let family = 0
  for (const row of rows) {
    const side = actingRoleSide(row.actingRole)
    if (side === 'staff') staff += row.count
    else if (side === 'family') family += row.count
  }
  return { 'messages.staff': staff, 'messages.family': family }
}
