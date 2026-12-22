import { describe, expect, it } from '@jest/globals'
import { groupsStartAnswer } from '../start-steps'

// The `groups` rules of the "Start of the club" checklist (club start checklist spec steps 3 and 4; #1843).
describe('groupsStartAnswer', () => {
  it('is open without a current or later season and without an active group', () => {
    expect(groupsStartAnswer({ currentOrLaterSeasons: 0, activeGroups: 0 })).toEqual({
      season: { done: false },
      groups: { done: false },
    })
  })

  it('is done with one of each', () => {
    expect(groupsStartAnswer({ currentOrLaterSeasons: 1, activeGroups: 3 })).toEqual({
      season: { done: true },
      groups: { done: true },
    })
  })
})
