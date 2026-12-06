// The final standings of a team category (open tournaments spec BR-OE10, REQ-OE15, M-OE6, Q-OE09; #1114): places
// 1…n of the category's accepted entries, ties allowed, published or hidden; individual categories have none. The
// public block shows them by team and club name only. Pure and client-safe.

export const MAX_PLACE = 200

export type PlaceInput = { entryId: string; place: number }

/**
 * BR-OE10: why a set of places is refused (422 `standings_invalid`), or null. Refused: an individual category, an entry
 * placed twice, an entry that is not an accepted entry of the category, a place below 1 or above the number of accepted
 * entries (at most 200), and publishing standings without a single place.
 */
export function standingsProblem(
  kind: string,
  places: readonly PlaceInput[],
  acceptedEntryIds: readonly string[],
  published: boolean,
): 'standings_invalid' | null {
  if (kind !== 'team') return 'standings_invalid'
  if (published && places.length === 0) return 'standings_invalid'
  const accepted = new Set(acceptedEntryIds)
  const highest = Math.min(MAX_PLACE, accepted.size)
  const seen = new Set<string>()
  for (const { entryId, place } of places) {
    if (seen.has(entryId) || !accepted.has(entryId)) return 'standings_invalid'
    if (!Number.isInteger(place) || place < 1 || place > highest) return 'standings_invalid'
    seen.add(entryId)
  }
  return null
}

/** The version of a category's standings (S5.2): the latest change of its rows, or null while it has none. */
export function standingsVersion(rows: readonly { updatedAt: Date }[]): string | null {
  if (rows.length === 0) return null
  return new Date(Math.max(...rows.map((row) => row.updatedAt.getTime()))).toISOString()
}

export type PlacedTeam = { place: number; teamName: string; clubName: string | null }

/** The standings in place order (ties by team name), each line a place and a team. */
export function orderedStandings(rows: readonly PlacedTeam[]): PlacedTeam[] {
  return [...rows].sort((a, b) => a.place - b.place || a.teamName.localeCompare(b.teamName, 'pl'))
}
