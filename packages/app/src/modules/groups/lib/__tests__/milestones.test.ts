import { describe, expect, it } from '@jest/globals'
import { groupsMilestones } from '../milestones'

// `first_group` (#1950): the earliest group of the club, deleted ones included; a second club's rows never count.
const A = { tenantId: 't-a', organizationId: 'o-a' }
const B = { tenantId: 't-b', organizationId: 'o-b' }

describe('groupsMilestones', () => {
  it('takes the earliest group of the club', () => {
    const rows = [
      { ...B, createdAt: new Date('2026-01-01T00:00:00Z') },
      { ...A, createdAt: new Date('2026-04-02T10:00:00Z') },
      { ...A, createdAt: new Date('2026-04-01T10:00:00Z') },
    ]
    expect(groupsMilestones(rows, A, ['first_group'])).toEqual({
      first_group: { at: '2026-04-01T10:00:00.000Z', precision: 'exact' },
    })
  })

  it('leaves first_group out when only another club has a group', () => {
    expect(groupsMilestones([{ ...B, createdAt: new Date('2026-01-01T00:00:00Z') }], A, ['first_group'])).toEqual({})
  })
})
