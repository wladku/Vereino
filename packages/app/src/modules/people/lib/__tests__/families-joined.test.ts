// Family invitations after the import spec phase 2 (REQ-FI04, DD-FI06; #1847): how a family counts, the row of each
// group and the totals of the card.
import { describe, expect, it } from '@jest/globals'
import { familiesJoinedSummary, familiesJoinedTotals, familyStatus, type FamilyContact } from '../families-joined'

const none = (email: string | null = 'a@example.com'): FamilyContact => ({ email, accountState: 'none' })
const state = (accountState: FamilyContact['accountState']): FamilyContact => ({ email: null, accountState })

describe('familyStatus', () => {
  it('is joined when any contact has an active account, whatever the others', () => {
    expect(familyStatus([state('invited'), state('active'), none()])).toBe('joined')
  })
  it('is invited when none is active but one is invited', () => {
    expect(familyStatus([none(), state('invited')])).toBe('invited')
  })
  it('is not invited when a contact has a valid e-mail and no account', () => {
    expect(familyStatus([none(null), none(' Ola@Example.com ')])).toBe('not_invited')
  })
  it('is no e-mail without a contact, without a valid e-mail, or with a blocked account only', () => {
    expect(familyStatus([])).toBe('no_email')
    expect(familyStatus([none(null), none('not-an-address')])).toBe('no_email')
    expect(familyStatus([{ email: 'b@example.com', accountState: 'blocked' }])).toBe('no_email')
  })
})

describe('familiesJoinedSummary', () => {
  const groups = [
    { groupId: 'g2', groupName: 'Orliki', sectionId: 's-g2', sectionName: 'Piłka nożna' },
    { groupId: 'g1', groupName: 'Żaki', sectionId: 's-g1', sectionName: 'Piłka nożna' },
    { groupId: 'g3', groupName: 'Basen', sectionId: 's-g3', sectionName: null },
    { groupId: 'g4', groupName: 'Aerobik', sectionId: 's-g4', sectionName: 'Fitness' },
    { groupId: 'g0', groupName: 'Orliki', sectionId: 's-g0', sectionName: 'Piłka nożna' },
    { groupId: 'g5', groupName: 'Aqua', sectionId: 's-g5', sectionName: null },
  ]

  it('counts each participant of a group once, by section then group name, groups without a section last', () => {
    const rows = familiesJoinedSummary(groups, [
      { groupId: 'g1', personId: 'c1', contacts: [state('active')] },
      { groupId: 'g1', personId: 'c1', contacts: [state('active')] },
      { groupId: 'g1', personId: 'c2', contacts: [state('invited')] },
      { groupId: 'g1', personId: 'c3', contacts: [none()] },
      { groupId: 'g1', personId: 'c4', contacts: [] },
      { groupId: 'g2', personId: 'c1', contacts: [state('active')] },
      { groupId: 'unknown', personId: 'c9', contacts: [state('active')] },
    ])
    expect(rows.map((row) => row.groupId)).toEqual(['g4', 'g0', 'g2', 'g1', 'g5', 'g3'])
    expect(rows.find((row) => row.groupId === 'g1')).toEqual({
      groupId: 'g1',
      groupName: 'Żaki',
      sectionId: 's-g1',
      sectionName: 'Piłka nożna',
      families: 4,
      joined: 1,
      invited: 1,
      notInvited: 1,
      noEmail: 1,
    })
    expect(rows.find((row) => row.groupId === 'g2')?.families).toBe(1)
    expect(rows.find((row) => row.groupId === 'g3')?.families).toBe(0)
  })

  it('orders a group without a section after one with, from either side', () => {
    const ordered = familiesJoinedSummary(
      [
        { groupId: 'a', groupName: 'A', sectionId: 's-a', sectionName: null },
        { groupId: 'b', groupName: 'B', sectionId: 's-b', sectionName: 'S' },
      ],
      [],
    )
    expect(ordered.map((row) => row.groupId)).toEqual(['b', 'a'])
  })

  it('totals the rows', () => {
    const rows = familiesJoinedSummary(groups.slice(0, 2), [
      { groupId: 'g1', personId: 'c1', contacts: [state('active')] },
      { groupId: 'g2', personId: 'c2', contacts: [none()] },
      { groupId: 'g2', personId: 'c3', contacts: [state('invited')] },
      { groupId: 'g2', personId: 'c4', contacts: [none(null)] },
    ])
    expect(familiesJoinedTotals(rows)).toEqual({ families: 4, joined: 1, invited: 1, notInvited: 1, noEmail: 1 })
    expect(familiesJoinedTotals([])).toEqual({ families: 0, joined: 0, invited: 0, notInvited: 0, noEmail: 0 })
  })
})
