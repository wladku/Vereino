// The `people` steps of the "Start of the club" checklist (club start checklist spec *Domain Vocabulary* steps 5, 8
// and 10, Q-CS02, Q-CS11; #1844):
// - `families`: a committed import, or at least one participant in a group today (either, Q-CS02); without `groups`
//   only the import half counts;
// - `coaches`: at least one coach (a `coach` or `assistant` group membership valid today, as the usage statistics
//   count it, Q-CS11) with an active account;
// - `first_coach_sign_in`: at least one of those coaches has signed in.
// - `families_invited` (optional, #1936; E53's step at catalogue position 5.5): at least one family of today's
//   participants has a contact with an invited or active account, i.e. an invitation was sent (the bulk invitation of
//   E53, or one by one) or the family already joined. The contacts are a participant's active guardians, or the
//   participant themself without one (DD-FI06 of the family invitations spec, the joined counter's reading).
// Without `groups` there is no coach definition and no bulk invitation, so the two coach steps and `families_invited`
// do not apply (left out of the widget).
import type { AccountState, ClubStartAnswer } from '@vereino/core'

export type PeopleStartFacts = {
  /** Imports of the club with `status = 'committed'`. */
  committedImports: number
  /** Participants in a group today; `null` when `groups` is not enabled. */
  groupParticipants: number | null
  /**
   * The last sign-in (null: never) of each coach of today with an active account; `null` when `groups` is not enabled.
   */
  coachSignIns: readonly (Date | null)[] | null
  /**
   * The account state of each contact (active guardian, or the participant without one) of today's participants who
   * has a linked account; `null` when `groups` is not enabled.
   */
  familyContactStates: readonly AccountState[] | null
}

/** A family counts as invited once a contact's account is invited (the e-mail went out) or active (joined). */
function familiesInvited(states: readonly AccountState[]): boolean {
  return states.some((state) => state === 'invited' || state === 'active')
}

export function peopleStartAnswer(facts: PeopleStartFacts): ClubStartAnswer {
  const families = { done: facts.committedImports > 0 || (facts.groupParticipants ?? 0) > 0 }
  const signIns = facts.coachSignIns
  const contacts = facts.familyContactStates
  if (signIns === null || contacts === null) {
    return {
      families,
      families_invited: { applies: false },
      coaches: { applies: false },
      first_coach_sign_in: { applies: false },
    }
  }
  return {
    families,
    families_invited: { done: familiesInvited(contacts) },
    coaches: { done: signIns.length > 0 },
    first_coach_sign_in: { done: signIns.some((signedInAt) => signedInAt !== null) },
  }
}
