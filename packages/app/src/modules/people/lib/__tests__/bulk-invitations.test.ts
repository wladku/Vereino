// Family invitations after the import spec phase 1 (REQ-FI01, REQ-FI02, DD-FI02…DD-FI04; #1846): the category of
// every guardian, the preview, which ids of a send are invited, the chunks and the club lock key.
import { describe, expect, it } from '@jest/globals'
import {
  BULK_CATEGORIES,
  BULK_INVITATION_CHUNK,
  bulkInvitationLockKey,
  bulkInvitationPlan,
  bulkReach,
  bulkPreview,
  bulkSendSplit,
  childrenOf,
  chunkIds,
  compareGuardians,
  heldForAdministratorCount,
  normalizedLogin,
  selectionKind,
  type BulkGuardian,
} from '../bulk-invitations'

const TODAY = '2026-12-21'

function guardian(overrides: Partial<BulkGuardian> & { personId: string }): BulkGuardian {
  return {
    displayName: `Guardian ${overrides.personId}`,
    email: `${overrides.personId}@example.com`,
    birthDate: '1985-04-01',
    accountState: 'none',
    linked: false,
    children: [{ firstName: 'Ola', groupName: 'Żaki' }],
    ...overrides,
  }
}

function plan(guardians: BulkGuardian[], takenLogins: string[] = [], threshold = 16) {
  return bulkInvitationPlan({ guardians, takenLogins: new Set(takenLogins), threshold, today: TODAY })
}

describe('normalizedLogin', () => {
  it('trims and lower-cases a valid address', () => {
    expect(normalizedLogin('  Anna.K@Example.COM ')).toBe('anna.k@example.com')
  })

  it('reads an empty, missing or invalid address as none', () => {
    expect(normalizedLogin(null)).toBeNull()
    expect(normalizedLogin(undefined)).toBeNull()
    expect(normalizedLogin('   ')).toBeNull()
    expect(normalizedLogin('not-an-address')).toBeNull()
  })
})

describe('compareGuardians', () => {
  it('sorts by name, then by id', () => {
    expect(compareGuardians({ displayName: 'A', personId: '2' }, { displayName: 'B', personId: '1' })).toBeLessThan(0)
    expect(compareGuardians({ displayName: 'A', personId: '1' }, { displayName: 'A', personId: '2' })).toBe(-1)
    expect(compareGuardians({ displayName: 'A', personId: '2' }, { displayName: 'A', personId: '1' })).toBe(1)
    expect(compareGuardians({ displayName: 'A', personId: '1' }, { displayName: 'A', personId: '1' })).toBe(0)
  })
})

describe('bulkInvitationPlan', () => {
  it('lists the categories in the order of the spec', () => {
    expect(BULK_CATEGORIES).toEqual([
      'joined',
      'invited',
      'blocked',
      'no_email',
      'no_birth_date',
      'below_age',
      'shared_email',
      'to_invite',
    ])
  })

  it('decides by the account first, then the e-mail, the birth date, the age and a shared address', () => {
    const result = plan(
      [
        guardian({ personId: 'a', displayName: 'Adam', accountState: 'active', linked: true, email: null }),
        guardian({ personId: 'b', displayName: 'Beata', accountState: 'invited', linked: true }),
        guardian({ personId: 'c', displayName: 'Cezary', accountState: 'blocked', linked: true }),
        guardian({ personId: 'd', displayName: 'Dorota', linked: true }),
        guardian({ personId: 'e', displayName: 'Ewa', email: 'broken' }),
        guardian({ personId: 'f', displayName: 'Filip', birthDate: null }),
        guardian({ personId: 'g', displayName: 'Gosia', birthDate: '2015-01-01' }),
        guardian({ personId: 'h', displayName: 'Henryk', email: 'Family@Example.com' }),
        guardian({ personId: 'i', displayName: 'Irena', email: 'family@example.com ' }),
        guardian({ personId: 'j', displayName: 'Jan', email: 'taken@example.com' }),
        guardian({ personId: 'k', displayName: 'Kasia' }),
      ],
      ['taken@example.com'],
    )
    expect(result.map((row) => [row.personId, row.category])).toEqual([
      ['a', 'joined'],
      ['b', 'invited'],
      ['c', 'blocked'],
      ['d', 'blocked'],
      ['e', 'no_email'],
      ['f', 'no_birth_date'],
      ['g', 'below_age'],
      ['h', 'to_invite'],
      ['i', 'shared_email'],
      ['j', 'shared_email'],
      ['k', 'to_invite'],
    ])
    expect(result.find((row) => row.personId === 'h')?.login).toBe('family@example.com')
    expect(result.find((row) => row.personId === 'e')?.login).toBeNull()
  })

  it('gives a shared address to the guardian who sorts first, whatever the input order', () => {
    const result = plan([
      guardian({ personId: 'z', displayName: 'Zofia', email: 'home@example.com' }),
      guardian({ personId: 'y', displayName: 'Agata', email: 'home@example.com' }),
    ])
    expect(result.map((row) => [row.displayName, row.category])).toEqual([
      ['Agata', 'to_invite'],
      ['Zofia', 'shared_email'],
    ])
  })

  it('does not let a guardian without an invitable state claim an address', () => {
    const result = plan([
      guardian({ personId: 'a', displayName: 'Adam', birthDate: null, email: 'home@example.com' }),
      guardian({ personId: 'b', displayName: 'Beata', email: 'home@example.com' }),
    ])
    expect(result.map((row) => row.category)).toEqual(['no_birth_date', 'to_invite'])
  })
})

describe('bulkPreview', () => {
  it('counts every category and lists names and children only, blocked accounts counted only', () => {
    const preview = bulkPreview(
      plan([
        guardian({ personId: 'a', displayName: 'Adam', accountState: 'blocked', linked: true }),
        guardian({ personId: 'b', displayName: 'Beata', children: [{ firstName: 'Ola', groupName: 'Żaki' }] }),
        guardian({ personId: 'c', displayName: 'Cezary', email: null }),
      ]),
    )
    expect(preview.counts).toEqual({
      toInvite: 1,
      invited: 0,
      joined: 0,
      blocked: 1,
      noEmail: 1,
      noBirthDate: 0,
      belowAge: 0,
      sharedEmail: 0,
    })
    expect(preview.items.toInvite).toEqual([
      { personId: 'b', displayName: 'Beata', children: [{ firstName: 'Ola', groupName: 'Żaki' }] },
    ])
    expect(preview.items.noEmail.map((item) => item.personId)).toEqual(['c'])
    expect(Object.keys(preview.items)).not.toContain('blocked')
    expect(JSON.stringify(preview)).not.toContain('@example.com')
  })
})

describe('bulkSendSplit', () => {
  it('invites only ids the plan holds as to_invite, once, and names why the others are skipped', () => {
    const planned = plan([
      guardian({ personId: 'a', displayName: 'Adam' }),
      guardian({ personId: 'b', displayName: 'Beata', accountState: 'invited', linked: true }),
    ])
    const split = bulkSendSplit(planned, ['a', 'b', 'x', 'a'])
    expect(split.invite.map((row) => row.personId)).toEqual(['a'])
    expect(split.skipped).toEqual([
      { personId: 'b', category: 'invited' },
      { personId: 'x', category: 'not_in_plan' },
    ])
  })
})

describe('chunkIds', () => {
  it('splits into sends of at most 50 by default', () => {
    const ids = Array.from({ length: 120 }, (_, index) => index)
    expect(BULK_INVITATION_CHUNK).toBe(50)
    expect(chunkIds(ids).map((chunk) => chunk.length)).toEqual([50, 50, 20])
    expect(chunkIds([], 3)).toEqual([])
    expect(chunkIds([1, 2, 3], 2)).toEqual([[1, 2], [3]])
  })

  it('refuses a size that is not a positive integer', () => {
    expect(() => chunkIds([1], 0)).toThrow(RangeError)
    expect(() => chunkIds([1], 1.5)).toThrow(RangeError)
  })
})

describe('bulkInvitationLockKey', () => {
  it('is one key per club', () => {
    expect(bulkInvitationLockKey('org-1')).toBe('people:bulk-invite:org-1')
  })
})

describe('childrenOf', () => {
  it('lists the wards among the rows by first name then group, leaving out wards without a name', () => {
    const rows = [
      { personId: 'w1', groupName: 'Żaki' },
      { personId: 'w2', groupName: 'Orliki' },
      { personId: 'w1', groupName: 'Basen' },
      { personId: 'w3', groupName: 'Orliki' },
      { personId: 'other', groupName: 'Orliki' },
    ]
    const names: Record<string, string | null> = { w1: 'Ola', w2: 'Adam', w3: null }
    expect(childrenOf(new Set(['w1', 'w2', 'w3']), rows, (id) => names[id] ?? null)).toEqual([
      { firstName: 'Adam', groupName: 'Orliki' },
      { firstName: 'Ola', groupName: 'Basen' },
      { firstName: 'Ola', groupName: 'Żaki' },
    ])
  })
})

describe('selectionKind', () => {
  it('names a group, a section or the whole club', () => {
    expect(selectionKind({ groupId: 'g', sectionId: 's' })).toBe('group')
    expect(selectionKind({ sectionId: 's' })).toBe('section')
    expect(selectionKind({ groupId: null, sectionId: null })).toBe('club')
  })
})

describe('bulkReach', () => {
  it('reaches the whole club for the administrator, whatever else the scope holds', () => {
    expect(bulkReach([{ kind: 'coordinator', ids: ['s1'] }, { kind: 'club_admin' }])).toEqual({ kind: 'club' })
  })
  it('reaches only the coordinated sections, never a coached group', () => {
    expect(
      bulkReach([
        { kind: 'coach', ids: ['g1'] },
        { kind: 'coordinator', ids: ['s2', 's1'] },
        { kind: 'coordinator', ids: ['s1'] },
        { kind: 'coordinator' },
      ]),
    ).toEqual({ kind: 'families', groupIds: [], sectionIds: ['s1', 's2'] })
  })
  it('reaches nobody for a coach, a member or a coordinator without a section', () => {
    expect(bulkReach([{ kind: 'coach', ids: ['g1'] }])).toEqual({ kind: 'none' })
    expect(bulkReach([{ kind: 'self_user' }])).toEqual({ kind: 'none' })
    expect(bulkReach([{ kind: 'coordinator', ids: [] }])).toEqual({ kind: 'none' })
  })
})

describe('heldForAdministratorCount', () => {
  it('counts each held-back guardian without an account once (#1902)', () => {
    expect(
      heldForAdministratorCount([{ id: 'a' }, { id: 'b', userId: null }, { id: 'a' }, { id: 'c', userId: 'user-c' }]),
    ).toBe(2)
  })
  it('is zero when nobody was held back', () => {
    expect(heldForAdministratorCount([])).toBe(0)
  })
})
