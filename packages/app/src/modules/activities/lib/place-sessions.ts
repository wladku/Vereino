// The read options of `activities.placeSessions.plannedSessions` (#1700, D-067 PC-1): by default the read returns the
// `planned` sessions only, as it always did; a caller may ask for the `cancelled` and `done` ones too. The option is a
// closed list, so `planned` is always read and no other status can be named.
import type { OccurrenceStatus } from './activities-rules'

/** The statuses a caller may add to the default `planned` read. */
export const PLACE_SESSION_EXTRA_STATUSES = ['cancelled', 'done'] as const

export type PlaceSessionExtraStatus = (typeof PLACE_SESSION_EXTRA_STATUSES)[number]

export type PlaceSessionReadOptions = {
  /** Also return the sessions with these statuses (default: none, `planned` only). */
  include?: readonly PlaceSessionExtraStatus[]
}

/** The statuses the read filters by: `planned` first, then each requested extra status once, in the closed list's order. */
export function placeSessionStatuses(options?: PlaceSessionReadOptions): OccurrenceStatus[] {
  const include = new Set<string>(options?.include ?? [])
  return ['planned', ...PLACE_SESSION_EXTRA_STATUSES.filter((status) => include.has(status))]
}
