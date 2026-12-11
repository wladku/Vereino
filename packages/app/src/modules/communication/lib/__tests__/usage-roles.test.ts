// The message metrics of the operator usage statistics (#1396): staff and family acting roles, others in neither.
import { describe, expect, it } from '@jest/globals'
import { actingRoleSide, foldMessageCounts } from '../usage-roles'

describe('actingRoleSide', () => {
  it('splits the acting roles into staff, family and neither', () => {
    for (const role of ['club_admin', 'coordinator', 'coach', 'assistant']) expect(actingRoleSide(role)).toBe('staff')
    for (const role of ['guardian', 'self', 'participant']) expect(actingRoleSide(role)).toBe('family')
    expect(actingRoleSide('system')).toBeNull()
    expect(actingRoleSide('treasurer')).toBeNull()
  })
})

describe('foldMessageCounts', () => {
  it('sums the counts of each side', () => {
    expect(
      foldMessageCounts([
        { actingRole: 'coach', count: 3 },
        { actingRole: 'club_admin', count: 1 },
        { actingRole: 'guardian', count: 4 },
        { actingRole: 'self', count: 2 },
        { actingRole: 'system', count: 9 },
      ]),
    ).toEqual({ 'messages.staff': 4, 'messages.family': 6 })
  })

  it('is 0 for both sides without messages', () => {
    expect(foldMessageCounts([])).toEqual({ 'messages.staff': 0, 'messages.family': 0 })
  })
})
