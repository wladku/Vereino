// The `activities` step of the "Start of the club" checklist (club start checklist spec *Domain Vocabulary* step 4a,
// #2096; gap analysis round 4, P43): `schedule` = the club has at least one active group and each active group has a
// planned series, i.e. a live, active recurring activity that has not ended before the club's today. A one-off event
// is no schedule. The step sits before the families are invited, so a guardian never activates into an empty calendar.
import type { ClubStartAnswer } from '@vereino/core'

export type ActivitiesStartFacts = {
  /** The ids of the club's live active groups (from `groups.directory`). */
  activeGroupIds: readonly string[]
  /** The group ids of the live active recurring activities that end on or after the club's today (or never). */
  plannedSeriesGroupIds: readonly string[]
}

export function activitiesStartAnswer(facts: ActivitiesStartFacts): ClubStartAnswer {
  const planned = new Set(facts.plannedSeriesGroupIds)
  const done = facts.activeGroupIds.length > 0 && facts.activeGroupIds.every((groupId) => planned.has(groupId))
  return { schedule: { done } }
}
