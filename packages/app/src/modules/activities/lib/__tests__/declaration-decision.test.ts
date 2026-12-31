import { describe, expect, it } from '@jest/globals'
import { declarationDecision, type DeclarationDecisionInput } from '../declaration-decision'

// New app style spec AC-VS03 (#2163): yellow only while the viewer's own answer waits.
const input = (overrides: Partial<DeclarationDecisionInput> = {}): DeclarationDecisionInput => ({
  kind: 'confirm',
  sessionStatus: 'planned',
  declaration: null,
  canAnswer: true,
  guardianDecides: false,
  ...overrides,
})

describe('declarationDecision', () => {
  it('asks nothing on a cancelled session', () => {
    expect(declarationDecision(input({ sessionStatus: 'cancelled' }))).toBeNull()
  })

  it('waits for the guardian on a ward pending answer, and is no decision for the ward who waits', () => {
    const declaration = { declared: 'yes', declarationStatus: 'pending_guardian' } as const
    expect(declarationDecision(input({ declaration, guardianDecides: true }))).toEqual({ state: 'awaiting' })
    expect(declarationDecision(input({ declaration, kind: 'absence_only', guardianDecides: true }))).toEqual({
      state: 'awaiting',
    })
    expect(declarationDecision(input({ declaration, guardianDecides: false }))).toBeNull()
  })

  it('never waits on a training (absence only)', () => {
    expect(declarationDecision(input({ kind: 'absence_only' }))).toBeNull()
    expect(
      declarationDecision(input({ kind: 'absence_only', declaration: { declared: 'no', declarationStatus: 'final' } })),
    ).toBeNull()
  })

  it('shows the answer of a confirm session as a band: success for yes, neutral for no', () => {
    expect(declarationDecision(input({ declaration: { declared: 'yes', declarationStatus: 'final' } }))).toEqual({
      state: 'decided',
      kind: 'success',
    })
    expect(
      declarationDecision(input({ declaration: { declared: 'no', declarationStatus: 'final' }, canAnswer: false })),
    ).toEqual({ state: 'decided', kind: 'neutral' })
  })

  it('waits while a confirm session has no answer the viewer may give, else is no decision', () => {
    expect(declarationDecision(input())).toEqual({ state: 'awaiting' })
    expect(declarationDecision(input({ declaration: { declared: 'unknown', declarationStatus: 'final' } }))).toEqual({
      state: 'awaiting',
    })
    expect(
      declarationDecision(input({ declaration: { declared: 'yes', declarationStatus: 'rejected_by_guardian' } })),
    ).toEqual({ state: 'awaiting' })
    expect(declarationDecision(input({ canAnswer: false }))).toBeNull()
  })
})
