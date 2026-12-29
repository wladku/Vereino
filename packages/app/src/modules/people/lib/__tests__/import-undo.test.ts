import { describe, expect, it } from '@jest/globals'
import {
  importGuardianshipChanged,
  undoReasons,
  undoTargets,
  type CreatedPersonFacts,
  type UndoRowInput,
} from '../import-undo'

const committedAt = new Date('2026-12-01T10:00:00Z')

function row(overrides: Partial<UndoRowInput>): UndoRowInput {
  return { rowNo: 1, committedAt, membershipStatus: null, result: null, ...overrides }
}

function facts(personId: string, overrides: Partial<CreatedPersonFacts> = {}): CreatedPersonFacts {
  return {
    personId,
    hasAccount: false,
    roleAssignments: 0,
    departureRequests: 0,
    otherGuardianships: 0,
    changedImportGuardianship: false,
    consentEvents: 0,
    inOtherImport: false,
    membershipInUse: false,
    otherMemberships: false,
    modulesWithHistory: [],
    ...overrides,
  }
}

describe('undoTargets', () => {
  it('collects the created persons, links and created memberships of committed rows, first row per person', () => {
    const targets = undoTargets([
      row({
        rowNo: 3,
        membershipStatus: 'membership_created',
        result: { createdPersonIds: ['p-guardian', 'p-child-2'], guardianshipIds: ['g-2', 'g-1'], membershipId: 'm-2' },
      }),
      row({ rowNo: 4, membershipStatus: 'membership_created', result: { membershipId: 'm-1' } }),
      row({
        rowNo: 1,
        membershipStatus: 'membership_created',
        result: { createdPersonIds: ['p-child-1', 'p-guardian'], guardianshipIds: ['g-1'], membershipId: 'm-1' },
      }),
    ])
    expect(targets.createdPersonIds).toEqual(['p-child-1', 'p-guardian', 'p-child-2'])
    expect(targets.guardianshipIds).toEqual(['g-1', 'g-2'])
    expect(targets.membershipIds).toEqual(['m-1', 'm-2'])
    expect(targets.rowNoByPerson.get('p-guardian')).toBe(1)
    expect(targets.rowNoByPerson.get('p-child-2')).toBe(3)
    expect(targets.rowNoByGuardianship).toEqual(
      new Map([
        ['g-1', 1],
        ['g-2', 3],
      ]),
    )
    expect(targets.rowNoByMembership).toEqual(
      new Map([
        ['m-1', 1],
        ['m-2', 3],
      ]),
    )
  })

  it('skips uncommitted rows, rows without a result, existing memberships and missing id lists', () => {
    const targets = undoTargets([
      row({ rowNo: 1, committedAt: null, result: { createdPersonIds: ['p-1'] } }),
      row({ rowNo: 2, result: null }),
      row({ rowNo: 3, membershipStatus: 'membership_existed', result: { membershipId: 'm-old' } }),
      row({ rowNo: 4, membershipStatus: 'membership_created', result: { membershipId: null } }),
      row({ rowNo: 5, committedAt: '2026-12-01T10:00:00Z', result: {} }),
    ])
    expect(targets).toEqual({
      createdPersonIds: [],
      guardianshipIds: [],
      membershipIds: [],
      rowNoByPerson: new Map(),
      rowNoByGuardianship: new Map(),
      rowNoByMembership: new Map(),
    })
  })
})

describe('undoReasons', () => {
  it('refuses a purged import on its own', () => {
    expect(undoReasons([facts('p-1', { hasAccount: true })], new Map(), true)).toEqual([{ code: 'purged' }])
  })

  it('is empty when no created person has anything outside the import', () => {
    expect(undoReasons([facts('p-1'), facts('p-2')], new Map([['p-1', 1]]), false)).toEqual([])
  })

  it('lists every reason in row order, then in the fixed order per person', () => {
    const reasons = undoReasons(
      [
        facts('p-late', {
          hasAccount: true,
          roleAssignments: 1,
          departureRequests: 2,
          otherGuardianships: 1,
          changedImportGuardianship: true,
          consentEvents: 1,
          inOtherImport: true,
          membershipInUse: true,
          otherMemberships: true,
          modulesWithHistory: ['activities', 'payments'],
        }),
        facts('p-early', { hasAccount: true }),
        facts('p-unknown', { consentEvents: 3 }),
      ],
      new Map([
        ['p-late', 7],
        ['p-early', 2],
      ]),
      false,
      [
        { code: 'membership_in_use', personId: 'p-matched-2', rowNo: 9 },
        { code: 'guardianship_changed', personId: 'p-matched', rowNo: 4 },
        { code: 'membership_in_use', personId: 'p-matched-3' },
      ],
    )
    expect(reasons).toEqual([
      { code: 'consents', personId: 'p-unknown', rowNo: 0 },
      { code: 'account', personId: 'p-early', rowNo: 2 },
      { code: 'account', personId: 'p-late', rowNo: 7 },
      { code: 'role_assignments', personId: 'p-late', rowNo: 7 },
      { code: 'departure_requests', personId: 'p-late', rowNo: 7 },
      { code: 'guardianships', personId: 'p-late', rowNo: 7 },
      { code: 'guardianship_changed', personId: 'p-late', rowNo: 7 },
      { code: 'consents', personId: 'p-late', rowNo: 7 },
      { code: 'other_import', personId: 'p-late', rowNo: 7 },
      { code: 'membership_in_use', personId: 'p-late', rowNo: 7 },
      { code: 'other_memberships', personId: 'p-late', rowNo: 7 },
      { code: 'history', personId: 'p-late', rowNo: 7, module: 'activities' },
      { code: 'history', personId: 'p-late', rowNo: 7, module: 'payments' },
      { code: 'membership_in_use', personId: 'p-matched-3' },
      { code: 'guardianship_changed', personId: 'p-matched', rowNo: 4 },
      { code: 'membership_in_use', personId: 'p-matched-2', rowNo: 9 },
    ])
  })
})

describe('importGuardianshipChanged', () => {
  it('is false for a link as the import wrote it', () => {
    expect(importGuardianshipChanged({ consents: {}, validTo: null })).toBe(false)
    expect(importGuardianshipChanged({ consents: null, validTo: undefined })).toBe(false)
  })

  it('is true for a link with consents or an end date', () => {
    expect(importGuardianshipChanged({ consents: { image: { granted: true } }, validTo: null })).toBe(true)
    expect(importGuardianshipChanged({ consents: {}, validTo: '2026-12-31' })).toBe(true)
  })
})

describe('importGuardianshipChanged after an edit', () => {
  const created = new Date('2026-12-01T10:00:00.000Z')

  it('makes a family link of the import a changed one', () => {
    expect(
      importGuardianshipChanged({ consents: {}, validTo: null, createdAt: created, updatedAt: new Date('2026-12-02') }),
    ).toBe(true)
  })
})
