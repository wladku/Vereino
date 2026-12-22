import { describe, expect, it } from '@jest/globals'
import { peopleStartAnswer } from '../start-steps'

// The `people` rules of the "Start of the club" checklist (club start checklist spec steps 5, 8 and 10; #1844).
describe('peopleStartAnswer', () => {
  it('is open on a fresh club', () => {
    expect(peopleStartAnswer({ committedImports: 0, groupParticipants: 0, coachSignIns: [] })).toEqual({
      families: { done: false },
      coaches: { done: false },
      first_coach_sign_in: { done: false },
    })
  })

  it('counts families after a committed import or a participant in a group (Q-CS02)', () => {
    expect(peopleStartAnswer({ committedImports: 1, groupParticipants: 0, coachSignIns: [] }).families).toEqual({
      done: true,
    })
    expect(peopleStartAnswer({ committedImports: 0, groupParticipants: 2, coachSignIns: [] }).families).toEqual({
      done: true,
    })
  })

  it('needs a coach with an active account, then one who signed in', () => {
    const neverSignedIn = peopleStartAnswer({ committedImports: 0, groupParticipants: 0, coachSignIns: [null] })
    expect(neverSignedIn.coaches).toEqual({ done: true })
    expect(neverSignedIn.first_coach_sign_in).toEqual({ done: false })
    const signedIn = peopleStartAnswer({
      committedImports: 0,
      groupParticipants: 0,
      coachSignIns: [null, new Date('2026-12-20T10:00:00Z')],
    })
    expect(signedIn.first_coach_sign_in).toEqual({ done: true })
  })

  it('without groups counts only the import and leaves the coach steps out', () => {
    expect(peopleStartAnswer({ committedImports: 0, groupParticipants: null, coachSignIns: null })).toEqual({
      families: { done: false },
      coaches: { applies: false },
      first_coach_sign_in: { applies: false },
    })
    expect(peopleStartAnswer({ committedImports: 1, groupParticipants: null, coachSignIns: null }).families).toEqual({
      done: true,
    })
  })
})
