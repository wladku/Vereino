// The `duties` part of the person data export (volunteer duty spec REQ-VD08, *Events* row `people.dataExport.duties`;
// person data export spec DD-X01; #1126): the subject's own sign-ups with the slot's name, session (or club event as a
// whole, phase 5) and time — never
// another volunteer, a phone or the slot's notes. Pure: the rows are passed in.

export const DUTIES_EXPORT_MODULE = 'duties' as const
/** RoPA A21 — volunteer duties (`docs/compliance/ropa.md`). */
export const DUTIES_EXPORT_ACTIVITY = 'A21' as const

export function signupExportRow(
  row: { id: string; slotId: string; status: string; createdAt: Date; slotStartsAt: Date; slotEndsAt: Date },
  slot: { name: string; occurrenceId?: string | null; clubEventId?: string | null } | null,
) {
  return {
    id: row.id,
    slotId: row.slotId,
    slotName: slot?.name ?? null,
    occurrenceId: slot?.occurrenceId ?? null,
    clubEventId: slot?.clubEventId ?? null,
    startsAt: row.slotStartsAt.toISOString(),
    endsAt: row.slotEndsAt.toISOString(),
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  }
}
