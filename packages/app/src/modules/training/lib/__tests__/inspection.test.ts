import { describe, expect, it } from '@jest/globals'
import type { Scope } from '@vereino/core'
import { inspectionGroupFilter, reachesGroup } from '../inspection'

const CLUB = { tenantId: 't', organizationId: 'o' }
const GROUP = { id: 'g1', sectionId: 's1' }

describe('inspectionGroupFilter (#2026)', () => {
  it('reaches every group for the administrator', () => {
    expect(inspectionGroupFilter([{ kind: 'club_admin' }, { kind: 'coach', ids: ['g1'] }])).toBeNull()
  })

  it('reaches the coordinated sections and the coached groups, without duplicates', () => {
    const scope: Scope = [
      { kind: 'coordinator', ids: ['s1'] },
      { kind: 'coach', ids: ['g1', 'g2'] },
      { kind: 'coach', ids: ['g1'] },
      { kind: 'coach' },
    ]
    expect(inspectionGroupFilter(scope)).toEqual({ sectionIds: ['s1'], groupIds: ['g1', 'g2'] })
  })

  it('reaches nothing for a guardian or the member alone', () => {
    expect(
      inspectionGroupFilter([
        { kind: 'guardian', ids: ['p1'] },
        { kind: 'self', ids: ['p2'] },
      ]),
    ).toBeUndefined()
    expect(inspectionGroupFilter([])).toBeUndefined()
  })
})

describe('reachesGroup (#2026)', () => {
  it('admits the coach of the group, the coordinator of its section and the administrator', () => {
    expect(reachesGroup([{ kind: 'coach', ids: ['g1'] }], GROUP, CLUB)).toBe(true)
    expect(reachesGroup([{ kind: 'coordinator', ids: ['s1'] }], GROUP, CLUB)).toBe(true)
    expect(reachesGroup([{ kind: 'club_admin' }], GROUP, CLUB)).toBe(true)
  })

  it('refuses another coach, another section, a guardian and the member themself', () => {
    expect(reachesGroup([{ kind: 'coach', ids: ['g2'] }], GROUP, CLUB)).toBe(false)
    expect(reachesGroup([{ kind: 'coordinator', ids: ['s2'] }], GROUP, CLUB)).toBe(false)
    expect(
      reachesGroup(
        [
          { kind: 'guardian', ids: ['g1'] },
          { kind: 'self', ids: ['g1'] },
        ],
        GROUP,
        CLUB,
      ),
    ).toBe(false)
  })
})
