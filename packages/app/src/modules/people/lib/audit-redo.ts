// Redo inputs of the `people` commands without personal data in the audit log (#1664).
//
// The command bus keeps a command's raw input in `action_logs.command_payload.__redoInput` unless the handler names
// a projection (`redoInput`) or turns replay off (`replayable: false`). An anonymisation clears the person's row,
// not those audit rows, so a raw input with names, a birth date, a PESEL or contact data would outlive the erasure.
// The undoable person updates therefore store their ids only, and their `redo` rebuilds the input from the entry's
// `snapshotAfter` — the same fields their undo restores from `snapshotBefore`, so a redo is the exact inverse of the
// undo (the PESEL, the notes and the import identifier are restored by neither).

/** The stored redo input of an undoable person command: the person id, or nothing when the session names the person. */
export type PersonRedoProjection = { id?: string }

/** The redo input `people.persons.update` stores: the person id only. */
export function personUpdateRedoProjection(personId: string): PersonRedoProjection {
  return { id: personId }
}

/** The redo input `people.persons.update_self` stores: nothing, the person is the session's own (`PUT /api/people/me`). */
export function selfUpdateRedoProjection(): PersonRedoProjection {
  return {}
}

/** The redo input `people.persons.create` stores: nothing, its redo is refused (the undone person is soft-deleted). */
export function personCreateRedoProjection(): PersonRedoProjection {
  return {}
}

/** The fields of a person snapshot (`personSnapshot`) a redo of `people.persons.update` puts back. */
export type PersonRedoSnapshot = {
  id: string
  firstName: string
  lastName: string
  preferredLocale: string | null
  birthDate: string | null
  email: string | null
  /** Absent in snapshots written before #26: the redo then leaves the phone as it is. */
  phone?: string | null
}

export type PersonUpdateRedoInput = {
  id: string
  firstName: string
  lastName: string
  preferredLocale: string | null
  birthDate: string | null
  email: string | null
  phone?: string | null
}

/**
 * The `people.persons.update` input a redo replays: the restorable fields of the entry's `snapshotAfter`. Null when
 * the entry carries no snapshot (the redo then fails like one without input).
 */
export function personUpdateRedoInput(snapshot: PersonRedoSnapshot | null | undefined): PersonUpdateRedoInput | null {
  if (!snapshot?.id) return null
  return {
    id: snapshot.id,
    firstName: snapshot.firstName,
    lastName: snapshot.lastName,
    preferredLocale: snapshot.preferredLocale,
    birthDate: snapshot.birthDate,
    email: snapshot.email,
    ...(snapshot.phone !== undefined ? { phone: snapshot.phone } : {}),
  }
}

/** The fields of a self-profile snapshot (`selfProfileSnapshot`) a redo of `people.persons.update_self` puts back. */
export type SelfRedoSnapshot = {
  id: string
  preferredLocale: string | null
  email: string | null
  phone: string | null
  shareContactWithCoachesAt: string | null
  sharePresenceWithGuardiansAt: string | null
  /** Absent in snapshots written before #91: the redo then leaves the consent as it is. */
  publishNameConsentAt?: string | null
  /** Absent in snapshots written before #922: the redo then leaves the consent as it is. */
  joinLiftsAt?: string | null
}

export type SelfUpdateRedoInput = {
  preferredLocale: string | null
  email: string | null
  phone: string | null
  shareContactWithCoaches: boolean
  sharePresenceWithGuardians: boolean
  publishNameConsent?: boolean
  joinLifts?: boolean
}

/**
 * The `people.persons.update_self` input a redo replays: the contact details and the consents of the entry's
 * `snapshotAfter` (a consent given → true, withdrawn → false, absent from an old snapshot → left as it is).
 */
export function selfUpdateRedoInput(snapshot: SelfRedoSnapshot | null | undefined): SelfUpdateRedoInput | null {
  if (!snapshot?.id) return null
  return {
    preferredLocale: snapshot.preferredLocale,
    email: snapshot.email,
    phone: snapshot.phone,
    shareContactWithCoaches: snapshot.shareContactWithCoachesAt !== null,
    sharePresenceWithGuardians: snapshot.sharePresenceWithGuardiansAt !== null,
    ...(snapshot.publishNameConsentAt !== undefined
      ? { publishNameConsent: snapshot.publishNameConsentAt !== null }
      : {}),
    ...(snapshot.joinLiftsAt !== undefined ? { joinLifts: snapshot.joinLiftsAt !== null } : {}),
  }
}
