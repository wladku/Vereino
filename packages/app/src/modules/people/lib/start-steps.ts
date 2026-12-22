// The `people` steps of the "Start of the club" checklist (club start checklist spec *Domain Vocabulary* steps 5, 8
// and 10, Q-CS02, Q-CS11; #1844):
// - `families`: a committed import, or at least one participant in a group today (either, Q-CS02); without `groups`
//   only the import half counts;
// - `coaches`: at least one coach (a `coach` or `assistant` group membership valid today, as the usage statistics
//   count it, Q-CS11) with an active account;
// - `first_coach_sign_in`: at least one of those coaches has signed in.
// Without `groups` there is no coach definition, so both coach steps do not apply (left out of the widget).
import type { ClubStartAnswer } from '@vereino/core'

export type PeopleStartFacts = {
  /** Imports of the club with `status = 'committed'`. */
  committedImports: number
  /** Participants in a group today; `null` when `groups` is not enabled. */
  groupParticipants: number | null
  /**
   * The last sign-in (null: never) of each coach of today with an active account; `null` when `groups` is not enabled.
   */
  coachSignIns: readonly (Date | null)[] | null
}

export function peopleStartAnswer(facts: PeopleStartFacts): ClubStartAnswer {
  const families = { done: facts.committedImports > 0 || (facts.groupParticipants ?? 0) > 0 }
  const signIns = facts.coachSignIns
  if (signIns === null) {
    return { families, coaches: { applies: false }, first_coach_sign_in: { applies: false } }
  }
  return {
    families,
    coaches: { done: signIns.length > 0 },
    first_coach_sign_in: { done: signIns.some((signedInAt) => signedInAt !== null) },
  }
}
