// The decision card of a declaration (new app style spec DD-VS05, AC-VS03, phase 2; #2163): whether one person's
// declaration for one session waits for the viewer's answer (the yellow `DecisionCard`), was answered (the white card
// with a status band: success for "Attending", neutral for "Not attending", never error), or is no decision at all (a
// plain card). Only the viewer's own decisions are yellow: a `confirm` session (a match) without an answer the viewer
// may give, and a ward's answer that waits for the guardian. A training (`absence_only`) never waits: silence means
// "expected". A cancelled session asks nothing. Pure; the pages render the same buttons as before inside the card.

export type DecisionDeclaration = {
  declared: 'yes' | 'no' | 'unknown'
  declarationStatus: 'final' | 'pending_guardian' | 'rejected_by_guardian'
} | null

export type DeclarationDecisionInput = {
  kind: 'absence_only' | 'confirm'
  /** The session's status: a cancelled one asks nothing. */
  sessionStatus: 'planned' | 'done' | 'cancelled'
  declaration: DecisionDeclaration
  /** The viewer may answer now (declarations open, the person may be declared for by the viewer). */
  canAnswer: boolean
  /** The viewer decides on the ward's pending answer (a guardian, declarations open). */
  guardianDecides: boolean
}

export type DeclarationDecision = { state: 'awaiting' } | { state: 'decided'; kind: 'success' | 'neutral' } | null

export function declarationDecision(input: DeclarationDecisionInput): DeclarationDecision {
  if (input.sessionStatus === 'cancelled') return null
  const { declaration } = input
  if (declaration?.declarationStatus === 'pending_guardian') return input.guardianDecides ? { state: 'awaiting' } : null
  if (input.kind === 'absence_only') return null
  if (declaration?.declarationStatus === 'final' && declaration.declared !== 'unknown') {
    return { state: 'decided', kind: declaration.declared === 'yes' ? 'success' : 'neutral' }
  }
  return input.canAnswer ? { state: 'awaiting' } : null
}
