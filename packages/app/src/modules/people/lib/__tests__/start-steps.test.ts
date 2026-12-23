import { describe, expect, it } from '@jest/globals'
import { peopleStartAnswer, type PeopleStartFacts } from '../start-steps'

// The `people` rules of the "Start of the club" checklist (club start checklist spec steps 5, 8 and 10; #1844), and E53's
// families invited step at 5.5 (#1936).
describe('peopleStartAnswer', () => {
  it('is open on a fresh club', () => {
    expect(
      peopleStartAnswer({ committedImports: 0, groupParticipants: 0, coachSignIns: [], familyContactStates: [] }),
    ).toEqual({
      families: { done: false },
      families_invited: { done: false },
      coaches: { done: false },
      first_coach_sign_in: { done: false },
    })
  })

  it('counts families after a committed import or a participant in a group (Q-CS02)', () => {
    expect(
      peopleStartAnswer({ committedImports: 1, groupParticipants: 0, coachSignIns: [], familyContactStates: [] })
        .families,
    ).toEqual({
      done: true,
    })
    expect(
      peopleStartAnswer({ committedImports: 0, groupParticipants: 2, coachSignIns: [], familyContactStates: [] })
        .families,
    ).toEqual({
      done: true,
    })
  })

  it('needs a coach with an active account, then one who signed in', () => {
    const neverSignedIn = peopleStartAnswer({
      committedImports: 0,
      groupParticipants: 0,
      coachSignIns: [null],
      familyContactStates: [],
    })
    expect(neverSignedIn.coaches).toEqual({ done: true })
    expect(neverSignedIn.first_coach_sign_in).toEqual({ done: false })
    const signedIn = peopleStartAnswer({
      committedImports: 0,
      groupParticipants: 0,
      coachSignIns: [null, new Date('2026-12-20T10:00:00Z')],
      familyContactStates: [],
    })
    expect(signedIn.first_coach_sign_in).toEqual({ done: true })
  })

  it('without groups counts only the import and leaves the coach steps out', () => {
    expect(
      peopleStartAnswer({
        committedImports: 0,
        groupParticipants: null,
        coachSignIns: null,
        familyContactStates: null,
      }),
    ).toEqual({
      families: { done: false },
      families_invited: { applies: false },
      coaches: { applies: false },
      first_coach_sign_in: { applies: false },
    })
    expect(
      peopleStartAnswer({ committedImports: 1, groupParticipants: null, coachSignIns: null, familyContactStates: null })
        .families,
    ).toEqual({
      done: true,
    })
  })

  it('counts families invited once a contact is invited or joined, never for none or blocked (#1936)', () => {
    const invited = (familyContactStates: PeopleStartFacts['familyContactStates']) =>
      peopleStartAnswer({ committedImports: 1, groupParticipants: 2, coachSignIns: [], familyContactStates })
        .families_invited
    expect(invited([])).toEqual({ done: false })
    expect(invited(['none', 'blocked'])).toEqual({ done: false })
    expect(invited(['blocked', 'invited'])).toEqual({ done: true })
    expect(invited(['active'])).toEqual({ done: true })
    // A read without the families' contacts never claims the step, even with the coaches read.
    expect(invited(null)).toEqual({ applies: false })
  })
})
