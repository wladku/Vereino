// Who has opened a thread since its newest message (#2188; foundation III DD-M13): the staff view "opened by n of m"
// and the list of addressed people who have not opened it. Pure rules, no I/O: the service reads the participants,
// the read markers, the messages and the guardianships. Only an in-app open moves a read marker, so a person who read
// the announcement in the e-mail only counts as not opened (e-mail opens are not tracked).
import { STAFF_PARTICIPANT_REASONS, type MessageAudience } from './thread-rules'

/**
 * The time of the newest message every addressed person may see: the newest message for everyone (`all`) that is not
 * deleted; a member's reply (`staff`) and a deleted message do not count. Null when there is none.
 */
export function newestAddressedMessageAt(
  views: ReadonlyArray<{ audience: MessageAudience; deleted: boolean; createdAt: Date }>,
): Date | null {
  let newest: Date | null = null
  for (const view of views) {
    if (view.audience !== 'all' || view.deleted) continue
    if (!newest || view.createdAt > newest) newest = view.createdAt
  }
  return newest
}

/** The addressed people of a thread: its participants who are not its staff (the author, coaches, staff who replied). */
export function addressedPersonIds(
  participants: ReadonlyArray<{ personId: string; reasons: readonly string[] }>,
): string[] {
  const staff = STAFF_PARTICIPANT_REASONS as readonly string[]
  const ids = new Set<string>()
  for (const participant of participants) {
    if (participant.reasons.some((reason) => staff.includes(reason))) continue
    ids.add(participant.personId)
  }
  return [...ids]
}

/**
 * Whether a read marker counts as opened: at or after the newest addressed message; without such a message any marker
 * counts. No marker is never opened.
 */
export function hasOpened(lastReadAt: Date | null, since: Date | null): boolean {
  if (!lastReadAt) return false
  return since === null || lastReadAt >= since
}

/**
 * The wards of each guardian among `guardianIds`, inverted from the active guardians of the thread's audience members
 * (`ward → guardians`); each ward once, in the order the map gives them.
 */
export function wardsByGuardian(
  guardiansByWard: ReadonlyMap<string, readonly string[]>,
  guardianIds: readonly string[],
): Map<string, string[]> {
  const wanted = new Set(guardianIds)
  const result = new Map<string, string[]>()
  for (const [wardId, guardians] of guardiansByWard) {
    for (const guardianId of guardians) {
      if (!wanted.has(guardianId)) continue
      const wards = result.get(guardianId) ?? []
      if (!wards.includes(wardId)) wards.push(wardId)
      result.set(guardianId, wards)
    }
  }
  return result
}

export type ReadStatusSummary = {
  addressedCount: number
  openedCount: number
  /** The addressed people who have not opened the thread since the newest addressed message, each once. */
  notOpenedIds: string[]
}

/** "Opened by n of m" and who has not opened the thread, from its addressed people and their read markers. */
export function readStatusSummary(
  addressedIds: readonly string[],
  readMarkers: ReadonlyMap<string, Date>,
  since: Date | null,
): ReadStatusSummary {
  const notOpenedIds: string[] = []
  let openedCount = 0
  for (const personId of addressedIds) {
    if (hasOpened(readMarkers.get(personId) ?? null, since)) openedCount += 1
    else notOpenedIds.push(personId)
  }
  return { addressedCount: addressedIds.length, openedCount, notOpenedIds }
}

/** Sorts rows by name (locale-aware, unnamed last), then by id, so the list keeps one order between requests. */
export function byName<T extends { personId: string; name: string | null }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    if (a.name === b.name) return a.personId.localeCompare(b.personId)
    if (a.name === null) return 1
    if (b.name === null) return -1
    return a.name.localeCompare(b.name) || a.personId.localeCompare(b.personId)
  })
}
