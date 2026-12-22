import { describe, expect, it } from '@jest/globals'
import {
  activeParticipantIdsByGroup,
  participantCountsByGroup,
  participantNamesByGroup,
  type ParticipantCountMembership,
} from '../participant-counts'

const ON = '2026-12-17'

function membership(overrides: Partial<ParticipantCountMembership>): ParticipantCountMembership {
  return { groupId: 'g1', personId: 'p1', role: 'participant', validFrom: '2026-09-01', validTo: null, ...overrides }
}

describe('participantCountsByGroup', () => {
  it('returns every requested group once, with 0 when nobody takes part', () => {
    expect(participantCountsByGroup(['g1', 'g2', 'g1'], [], new Set(['g1', 'g2']), ON)).toEqual({ g1: 0, g2: 0 })
    expect(participantCountsByGroup([], [membership({})], new Set(['g1']), ON)).toEqual({})
  })

  it('counts distinct participants active on the date, per group', () => {
    const counts = participantCountsByGroup(
      ['g1', 'g2'],
      [
        membership({ personId: 'p1' }),
        // The same person twice in one group counts once.
        membership({ personId: 'p1', validFrom: '2026-01-01', validTo: '2026-12-31' }),
        membership({ personId: 'p2', validTo: ON }),
        // Starts on the date: active.
        membership({ personId: 'p3', validFrom: ON }),
        // One person in two groups counts in both.
        membership({ groupId: 'g2', personId: 'p1' }),
      ],
      new Set(['g1', 'g2']),
      ON,
    )
    expect(counts).toEqual({ g1: 3, g2: 1 })
  })

  it('leaves out coaches, assistants, ended or future memberships, unrequested and not-live groups', () => {
    const counts = participantCountsByGroup(
      ['g1', 'gone'],
      [
        membership({ personId: 'c1', role: 'coach' }),
        membership({ personId: 'a1', role: 'assistant' }),
        membership({ personId: 'p1', validTo: '2026-12-16' }),
        membership({ personId: 'p2', validFrom: '2026-12-18' }),
        membership({ groupId: 'other', personId: 'p3' }),
        membership({ groupId: 'gone', personId: 'p4' }),
      ],
      new Set(['g1']),
      ON,
    )
    expect(counts).toEqual({ g1: 0, gone: 0 })
  })
})

describe('participantNamesByGroup', () => {
  it('names the active participants of each group, sorted by surname then first name, without ids', () => {
    const people = activeParticipantIdsByGroup(
      ['g1', 'g2', 'gone'],
      [
        membership({ personId: 'p1' }),
        membership({ personId: 'p2' }),
        membership({ personId: 'p3' }),
        membership({ personId: 'c1', role: 'coach' }),
        membership({ groupId: 'g2', personId: 'p1' }),
        membership({ groupId: 'gone', personId: 'p2' }),
      ],
      new Set(['g1', 'g2']),
      ON,
    )
    const directory = new Map([
      ['p1', { firstName: 'Zofia', lastName: 'Łuczak' }],
      ['p2', { firstName: 'Adam', lastName: 'Lis' }],
      ['p3', { firstName: 'Ala', lastName: 'Lis' }],
      ['c1', { firstName: 'Coach', lastName: 'Never' }],
    ])
    expect(participantNamesByGroup(people, directory)).toEqual({
      g1: [
        { firstName: 'Adam', lastName: 'Lis' },
        { firstName: 'Ala', lastName: 'Lis' },
        { firstName: 'Zofia', lastName: 'Łuczak' },
      ],
      g2: [{ firstName: 'Zofia', lastName: 'Łuczak' }],
      gone: [],
    })
  })

  it('leaves out a person the directory does not return and an anonymised person', () => {
    const people = new Map([['g1', new Set(['p1', 'p2', 'p3'])]])
    const directory = new Map([
      ['p1', { firstName: 'Ola', lastName: 'Nowak' }],
      ['p2', { firstName: 'Former member', lastName: '', anonymized: true }],
    ])
    expect(participantNamesByGroup(people, directory)).toEqual({ g1: [{ firstName: 'Ola', lastName: 'Nowak' }] })
  })
})
