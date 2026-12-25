import { describe, expect, it } from '@jest/globals'
import { clubCoreMilestones } from '../milestones'

// `club_created` (#1950): the creation time of the club's own organization; a second club's row never counts.
const A = { tenantId: 't-a', organizationId: 'o-a' }
const B = { tenantId: 't-b', organizationId: 'o-b' }

describe('clubCoreMilestones', () => {
  it('reads club_created from the club organization only', () => {
    const rows = [
      { ...B, createdAt: new Date('2026-01-01T08:00:00Z') },
      { ...A, createdAt: '2026-03-01T08:00:00.000Z' },
    ]
    expect(clubCoreMilestones(rows, A, ['club_created'])).toEqual({
      club_created: { at: '2026-03-01T08:00:00.000Z', precision: 'exact' },
    })
  })

  it('leaves the key out without evidence of the club and for keys it does not own', () => {
    expect(clubCoreMilestones([{ ...B, createdAt: new Date('2026-01-01T08:00:00Z') }], A, ['club_created'])).toEqual({})
    expect(clubCoreMilestones([{ ...A, createdAt: new Date() }], A, ['first_group'])).toEqual({})
  })
})
