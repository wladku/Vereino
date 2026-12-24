import { describe, expect, it } from '@jest/globals'
import { keepLiftParties } from '../circle'

// Match call-up spec DD-SQ10 (#1927): a family that already holds a lift or a request stays in the narrowed circle.
describe('keepLiftParties', () => {
  const roster = ['kid-a', 'kid-b', 'kid-c', 'adult-d']
  const guardiansOf = new Map([
    ['kid-b', ['mum-b']],
    ['kid-c', ['dad-c']],
  ])

  it('keeps the narrowed participants in roster order when nobody holds a lift', () => {
    expect(
      keepLiftParties({
        rosterParticipantIds: roster,
        narrowedIds: ['adult-d', 'kid-a'],
        partyIds: new Set(),
        guardiansOf,
      }),
    ).toEqual(['kid-a', 'adult-d'])
  })

  it('keeps a left-out child whose guardian or who themselves is a party', () => {
    expect(
      keepLiftParties({
        rosterParticipantIds: roster,
        narrowedIds: ['kid-a'],
        partyIds: new Set(['mum-b', 'adult-d']),
        guardiansOf,
      }),
    ).toEqual(['kid-a', 'kid-b', 'adult-d'])
  })

  it('keeps a left-out child seated as a passenger', () => {
    expect(
      keepLiftParties({ rosterParticipantIds: roster, narrowedIds: [], partyIds: new Set(['kid-c']), guardiansOf }),
    ).toEqual(['kid-c'])
  })
})
