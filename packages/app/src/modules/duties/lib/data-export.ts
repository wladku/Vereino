// The `duties` part of the person data export (volunteer duty spec REQ-VD08, *Events* row `people.dataExport.duties`;
// person data export spec DD-X01; #1126): the subject's own sign-ups with the slot's name, session and time — never
// another volunteer, a phone or the slot's notes. Pure: the rows are passed in.

export const DUTIES_EXPORT_MODULE = 'duties' as const
/** RoPA A20 — volunteer duties (`docs/compliance/ropa.md`). */
export const DUTIES_EXPORT_ACTIVITY = 'A20' as const

export function signupExportRow(
  row: { id: string; slotId: string; status: string; createdAt: Date; slotStartsAt: Date; slotEndsAt: Date },
  slot: { name: string; occurrenceId: string } | null,
) {
  return {
    id: row.id,
    slotId: row.slotId,
    slotName: slot?.name ?? null,
    occurrenceId: slot?.occurrenceId ?? null,
    startsAt: row.slotStartsAt.toISOString(),
    endsAt: row.slotEndsAt.toISOString(),
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  }
}
