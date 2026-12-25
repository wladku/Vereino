// The pure rules of the thread scope seam (#1860, D-067 PC-8): the type pattern, the token, the provider check and
// the normalisers that make the core fail closed on whatever a provider answers.
import { describe, expect, it } from '@jest/globals'
import { THREAD_SCOPE_TYPES } from '../thread-rules'
import {
  THREAD_SCOPE_TOKEN_PREFIX,
  currentScopeParticipants,
  isBuiltInThreadScope,
  isModuleThreadScopeType,
  joiningParticipantRow,
  normalizeSectionSnapshot,
  normalizeThreadScopeAccess,
  normalizeThreadScopeParticipants,
  participantsAmong,
  scopeParticipantRows,
  threadScopeProviderProblem,
  threadScopeToken,
  unnamedParticipantIds,
} from '../thread-scopes'

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const C = '00000000-0000-4000-8000-00000000000c'
const D = '00000000-0000-4000-8000-00000000000d'

const noop = () => Promise.resolve(null)

describe('thread scope types', () => {
  it('knows the built-in scope types', () => {
    for (const type of THREAD_SCOPE_TYPES) expect(isBuiltInThreadScope(type)).toBe(true)
    expect(isBuiltInThreadScope('some_scope')).toBe(false)
  })

  it('accepts a module type by the pattern and never a built-in one', () => {
    expect(isModuleThreadScopeType('some_scope')).toBe(true)
    expect(isModuleThreadScopeType('abc')).toBe(true)
    expect(isModuleThreadScopeType(`a${'b'.repeat(39)}`)).toBe(true)
    expect(isModuleThreadScopeType(`a${'b'.repeat(40)}`)).toBe(false)
    expect(isModuleThreadScopeType('ab')).toBe(false)
    expect(isModuleThreadScopeType('Some_scope')).toBe(false)
    expect(isModuleThreadScopeType('1scope')).toBe(false)
    expect(isModuleThreadScopeType('some-scope')).toBe(false)
    expect(isModuleThreadScopeType('group')).toBe(false)
    expect(isModuleThreadScopeType('direct')).toBe(false)
    expect(isModuleThreadScopeType(undefined)).toBe(false)
    expect(isModuleThreadScopeType(42)).toBe(false)
  })

  it('names the DI token of a type', () => {
    expect(threadScopeToken('some_scope')).toBe('communication.threadScope.some_scope')
    expect(THREAD_SCOPE_TOKEN_PREFIX).toBe('communication.threadScope.')
  })
})

describe('threadScopeProviderProblem', () => {
  const valid = { type: 'some_scope', participants: noop, access: noop, sectionSnapshot: noop }

  it('accepts a complete provider', () => {
    expect(threadScopeProviderProblem(valid)).toBeNull()
  })

  it('refuses anything but an object', () => {
    expect(threadScopeProviderProblem(null)).toBe('not an object')
    expect(threadScopeProviderProblem('some_scope')).toBe('not an object')
  })

  it('refuses an invalid or built-in type', () => {
    expect(threadScopeProviderProblem({ ...valid, type: 'Some' })).toMatch(/^type must match/)
    expect(threadScopeProviderProblem({ ...valid, type: 'club' })).toMatch(/built-in/)
  })

  it('refuses a missing answer', () => {
    expect(threadScopeProviderProblem({ ...valid, participants: undefined })).toBe('participants must be a function')
    expect(threadScopeProviderProblem({ ...valid, access: true })).toBe('access must be a function')
    expect(threadScopeProviderProblem({ ...valid, sectionSnapshot: null })).toBe('sectionSnapshot must be a function')
  })
})

describe('normalizeThreadScopeAccess', () => {
  it('grants only a literal true', () => {
    expect(normalizeThreadScopeAccess({ read: true, post: true })).toEqual({ read: true, post: true })
    expect(normalizeThreadScopeAccess({ read: true, post: false })).toEqual({ read: true, post: false })
    expect(normalizeThreadScopeAccess({ read: 'yes', post: 1 })).toEqual({ read: false, post: false })
  })

  it('never lets a caller post without reading', () => {
    expect(normalizeThreadScopeAccess({ read: false, post: true })).toEqual({ read: false, post: false })
  })

  it('refuses anything but an object', () => {
    expect(normalizeThreadScopeAccess(undefined)).toEqual({ read: false, post: false })
    expect(normalizeThreadScopeAccess(true)).toEqual({ read: false, post: false })
  })
})

describe('normalizeThreadScopeParticipants', () => {
  it('keeps valid persons with the closed reasons, merged and sorted', () => {
    expect(
      normalizeThreadScopeParticipants([
        { personId: B, reasons: ['participant'] },
        { personId: A.toUpperCase(), reasons: ['staff', 'author', 'unknown'] },
        { personId: B, reasons: ['guardian', 'participant'] },
      ]),
    ).toEqual([
      { personId: A, reasons: ['staff'] },
      { personId: B, reasons: ['guardian', 'participant'] },
    ])
  })

  it('gives `participant` to a person without a valid reason', () => {
    expect(normalizeThreadScopeParticipants([{ personId: A }, { personId: B, reasons: ['author'] }])).toEqual([
      { personId: A, reasons: ['participant'] },
      { personId: B, reasons: ['participant'] },
    ])
  })

  it('drops entries without a valid person id', () => {
    expect(
      normalizeThreadScopeParticipants([
        null,
        'x',
        { personId: 'not-a-uuid' },
        { personId: 7 },
        { reasons: ['coach'] },
      ]),
    ).toEqual([])
  })

  it('answers no one for anything but an array', () => {
    expect(normalizeThreadScopeParticipants(undefined)).toEqual([])
    expect(normalizeThreadScopeParticipants({ personId: A })).toEqual([])
  })
})

describe('participantsAmong', () => {
  it('keeps the persons the club knows only', () => {
    const rows = [
      { personId: A, reasons: ['participant' as const] },
      { personId: B, reasons: ['coach' as const] },
    ]
    expect(participantsAmong(rows, new Set([B, C]))).toEqual([{ personId: B, reasons: ['coach'] }])
  })
})

describe('normalizeSectionSnapshot', () => {
  it('keeps a section id and drops anything else', () => {
    expect(normalizeSectionSnapshot(A.toUpperCase())).toBe(A)
    expect(normalizeSectionSnapshot('section')).toBeNull()
    expect(normalizeSectionSnapshot(null)).toBeNull()
    expect(normalizeSectionSnapshot(undefined)).toBeNull()
  })
})

describe('scopeParticipantRows', () => {
  it('adds the author to the provider participants', () => {
    expect(scopeParticipantRows([{ personId: B, reasons: ['participant'] }], A)).toEqual([
      { personId: A, reasons: ['author'] },
      { personId: B, reasons: ['participant'] },
    ])
  })

  it('merges the author with the reasons the provider names them for', () => {
    expect(
      scopeParticipantRows(
        [
          { personId: C, reasons: ['participant'] },
          { personId: A, reasons: ['staff'] },
        ],
        A,
      ),
    ).toEqual([
      { personId: A, reasons: ['author', 'staff'] },
      { personId: C, reasons: ['participant'] },
    ])
  })
})

describe('joiningParticipantRow', () => {
  it('joins a caller the provider does not name as a member', () => {
    expect(joiningParticipantRow(A)).toEqual({ personId: A, reasons: ['direct'] })
  })
})

describe('unnamedParticipantIds (#1997)', () => {
  it('lists the stored participants neither named today nor already admitted', () => {
    const stored = [{ personId: A }, { personId: B }, { personId: C }, { personId: D }]
    expect(unnamedParticipantIds(stored, [{ personId: A, reasons: ['coach'] }], new Set([D]))).toEqual([B, C])
    expect(unnamedParticipantIds([], [], new Set())).toEqual([])
  })
})

describe('currentScopeParticipants (#1997)', () => {
  const stored = [{ personId: D }, { personId: A }, { personId: B }, { personId: C }]

  it('reaches only those named today or still let read, never on a stored row alone', () => {
    // A named today; B dropped and refused; C not named but still lets read; D named again (restored).
    expect(
      currentScopeParticipants(
        stored,
        [
          { personId: A, reasons: ['coach'] },
          { personId: D, reasons: ['guardian'] },
        ],
        new Set([C]),
        null,
      ),
    ).toEqual([
      { personId: A, reasons: ['coach'] },
      { personId: C, reasons: ['direct'] },
      { personId: D, reasons: ['guardian'] },
    ])
  })

  it("takes today's reasons, so a narrowed former coach is a member", () => {
    const rows = currentScopeParticipants(
      [{ personId: A }],
      [{ personId: A, reasons: ['participant'] }],
      new Set(),
      null,
    )
    expect(rows).toEqual([{ personId: A, reasons: ['participant'] }])
  })

  it("keeps the thread author's own reason while they may read, and drops them when they may not", () => {
    expect(currentScopeParticipants(stored, [{ personId: A, reasons: ['participant'] }], new Set([B]), A)).toEqual([
      { personId: A, reasons: ['author', 'participant'] },
      { personId: B, reasons: ['direct'] },
    ])
    expect(currentScopeParticipants(stored, [], new Set([A]), A)).toEqual([
      { personId: A, reasons: ['author', 'direct'] },
    ])
    expect(currentScopeParticipants(stored, [], new Set(), A)).toEqual([])
  })

  it('ignores a named person without a stored row (they are stored before the reply reads)', () => {
    expect(currentScopeParticipants([], [{ personId: A, reasons: ['coach'] }], new Set([B]), null)).toEqual([])
  })
})
