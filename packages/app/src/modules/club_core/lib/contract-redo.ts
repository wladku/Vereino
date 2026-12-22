// Redo inputs of `club_core.contracts.create|update` without free text in the audit log (#1879; the rule of #1664,
// lesson `command-input-with-secrets-is-not-replayable`).
//
// The command bus keeps a command's raw input in `action_logs.command_payload.__redoInput` unless the handler names a
// projection (`redoInput`). A contract's `notes` are free text that may be about a person (a coach contract), so the
// contract commands store no input field there: the create stores nothing, the update the contract id only, and their
// `redo` rebuilds the input from the entry's `snapshotAfter` — the same fields their undo restores from
// `snapshotBefore`, so a redo is the exact inverse of the undo.
import type { CoachTerms, FacilityTerms } from './contracts'

/** The fields of a contract snapshot (`contractSnapshot` in `commands/contracts.ts`) a redo puts back. */
export type ContractRedoSnapshot = {
  id: string
  partyType: string
  partyId: string
  kind: string
  validFrom: string
  validTo: string | null
  terms: CoachTerms | FacilityTerms | null
  /** Absent in snapshots written before #1879: the redo then leaves the notes as they are. */
  notes?: string | null
}

/** The stored redo input of a contract command: the contract id for an update, nothing for a create. */
export type ContractRedoProjection = { id?: string }

/** The redo input `club_core.contracts.create` stores: nothing, its `redo` rebuilds the input from `snapshotAfter`. */
export function contractCreateRedoProjection(): ContractRedoProjection {
  return {}
}

/** The redo input `club_core.contracts.update` stores: the contract id only. */
export function contractUpdateRedoProjection(contractId: string): ContractRedoProjection {
  return { id: contractId }
}

function notesOf(snapshot: ContractRedoSnapshot): { notes?: string | null } {
  return snapshot.notes !== undefined ? { notes: snapshot.notes } : {}
}

/**
 * The `club_core.contracts.create` input a redo replays: the party, kind, period, terms and notes of the entry's
 * `snapshotAfter`. Null when the entry carries no snapshot (the redo then fails like one without input).
 */
export function contractCreateRedoInput(
  snapshot: ContractRedoSnapshot | null | undefined,
): Record<string, unknown> | null {
  if (!snapshot?.id) return null
  return {
    partyType: snapshot.partyType,
    partyId: snapshot.partyId,
    kind: snapshot.kind,
    validFrom: snapshot.validFrom,
    validTo: snapshot.validTo,
    terms: snapshot.terms,
    ...notesOf(snapshot),
  }
}

/**
 * The `club_core.contracts.update` input a redo replays: the period, terms and notes of the entry's `snapshotAfter`.
 * Null when the entry carries no snapshot.
 */
export function contractUpdateRedoInput(
  snapshot: ContractRedoSnapshot | null | undefined,
): Record<string, unknown> | null {
  if (!snapshot?.id) return null
  return {
    id: snapshot.id,
    validFrom: snapshot.validFrom,
    validTo: snapshot.validTo,
    terms: snapshot.terms,
    ...notesOf(snapshot),
  }
}
