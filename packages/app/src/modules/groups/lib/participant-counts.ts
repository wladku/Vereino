// The count rule of `groups.activeParticipantCounts` (#1700, D-067 PC-2): per requested group, the distinct people with
// a live `participant` membership active on the date, in a live group. A person counts once per group, coaches and
// assistants never; a group that is not live (deleted, or not in the caller's club) counts 0. Only counts leave
// `groups`: no person id.
import { isActiveAt, type CalendarDate } from '@vereino/core'
import type { MembershipRole } from './groups-rules'

export type ParticipantCountMembership = {
  groupId: string
  personId: string
  role: MembershipRole
  validFrom: CalendarDate
  validTo: CalendarDate | null
}

/** Every requested group id once, each with its count (0 when it has no active participant or is not live). */
export function participantCountsByGroup(
  groupIds: readonly string[],
  memberships: readonly ParticipantCountMembership[],
  liveGroupIds: ReadonlySet<string>,
  onDate: CalendarDate,
): Record<string, number> {
  const people = new Map<string, Set<string>>(groupIds.map((id) => [id, new Set<string>()]))
  for (const membership of memberships) {
    const persons = people.get(membership.groupId)
    if (!persons || !liveGroupIds.has(membership.groupId) || membership.role !== 'participant') continue
    if (!isActiveAt({ validFrom: membership.validFrom, validTo: membership.validTo }, onDate)) continue
    persons.add(membership.personId)
  }
  return Object.fromEntries([...people].map(([id, persons]) => [id, persons.size]))
}
