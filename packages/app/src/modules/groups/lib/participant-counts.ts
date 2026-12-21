// The participant rule of `groups.activeParticipantCounts` (#1700, D-067 PC-2) and `groups.activeParticipantNames`
// (#1860, D-067 PC-7): per requested group, the distinct people with a live `participant` membership active on the
// date, in a live group. A person counts once per group, coaches and assistants never; a group that is not live
// (deleted, or not in the caller's club) has nobody. Only counts and names leave `groups`: no person id.
import { isActiveAt, type CalendarDate } from '@vereino/core'
import type { MembershipRole } from './groups-rules'

export type ParticipantCountMembership = {
  groupId: string
  personId: string
  role: MembershipRole
  validFrom: CalendarDate
  validTo: CalendarDate | null
}

/** Every requested group id once, each with the distinct person ids of its active participants (empty when none). */
export function activeParticipantIdsByGroup(
  groupIds: readonly string[],
  memberships: readonly ParticipantCountMembership[],
  liveGroupIds: ReadonlySet<string>,
  onDate: CalendarDate,
): Map<string, Set<string>> {
  const people = new Map<string, Set<string>>(groupIds.map((id) => [id, new Set<string>()]))
  for (const membership of memberships) {
    const persons = people.get(membership.groupId)
    if (!persons || !liveGroupIds.has(membership.groupId) || membership.role !== 'participant') continue
    if (!isActiveAt({ validFrom: membership.validFrom, validTo: membership.validTo }, onDate)) continue
    persons.add(membership.personId)
  }
  return people
}

/** Every requested group id once, each with its count (0 when it has no active participant or is not live). */
export function participantCountsByGroup(
  groupIds: readonly string[],
  memberships: readonly ParticipantCountMembership[],
  liveGroupIds: ReadonlySet<string>,
  onDate: CalendarDate,
): Record<string, number> {
  const people = activeParticipantIdsByGroup(groupIds, memberships, liveGroupIds, onDate)
  return Object.fromEntries([...people].map(([id, persons]) => [id, persons.size]))
}

export type ParticipantName = { firstName: string; lastName: string }

/** The directory data `participantNamesByGroup` needs of a person (`people.personDirectory`'s entry). */
export type ParticipantNameSource = { firstName: string; lastName: string; anonymized?: boolean }

/**
 * Every requested group id once, each with the first name and surname of its active participants, sorted by surname
 * and then first name (Polish collation). A person the directory does not return (deleted, or of another club) and an
 * anonymised person are left out. Only the two name fields leave: no id, no contact, no birth date.
 */
export function participantNamesByGroup(
  people: ReadonlyMap<string, ReadonlySet<string>>,
  directory: ReadonlyMap<string, ParticipantNameSource>,
): Record<string, ParticipantName[]> {
  const collator = new Intl.Collator('pl', { sensitivity: 'base' })
  const byName = (a: ParticipantName, b: ParticipantName) =>
    collator.compare(a.lastName, b.lastName) || collator.compare(a.firstName, b.firstName)
  return Object.fromEntries(
    [...people].map(([groupId, personIds]) => {
      const names: ParticipantName[] = []
      for (const personId of personIds) {
        const entry = directory.get(personId)
        if (!entry || entry.anonymized) continue
        names.push({ firstName: entry.firstName, lastName: entry.lastName })
      }
      return [groupId, names.sort(byName)]
    }),
  )
}
