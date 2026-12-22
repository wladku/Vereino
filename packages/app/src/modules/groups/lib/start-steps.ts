// The `groups` steps of the "Start of the club" checklist (club start checklist spec *Domain Vocabulary* steps 3 and 4,
// DD-CS02; #1843): `season` = a season covers the club's today or starts later; `groups` = at least one active group.
import type { ClubStartAnswer } from '@vereino/core'

export type GroupsStartFacts = {
  /** Live seasons with `ends_on` on or after the club's today. */
  currentOrLaterSeasons: number
  /** Live active groups. */
  activeGroups: number
}

export function groupsStartAnswer(facts: GroupsStartFacts): ClubStartAnswer {
  return {
    season: { done: facts.currentOrLaterSeasons > 0 },
    groups: { done: facts.activeGroups > 0 },
  }
}
