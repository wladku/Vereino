// The `lifts` part of the person data export (parent lifts spec REQ-LF13; person data export spec DD-X01; #922): the
// subject's own offers, requests, the lifts they ride in and their notice acknowledgements — never another family's
// name, place or phone. Pure: the decrypted rows are passed in.

export const LIFTS_EXPORT_MODULE = 'lifts' as const
/** RoPA A19 — parent lifts (`docs/compliance/ropa.md`). */
export const LIFTS_EXPORT_ACTIVITY = 'A19' as const

type Stamped = { id: string; occurrenceId: string; direction: string; status: string; createdAt: Date }

export function offerExportRow(
  row: Stamped & { seats: number; pickupPlace: string; pickupTime: string; note: string | null },
) {
  return {
    id: row.id,
    occurrenceId: row.occurrenceId,
    direction: row.direction,
    status: row.status,
    seats: row.seats,
    pickupPlace: row.pickupPlace,
    pickupTime: row.pickupTime,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  }
}

/** A request the subject sent (with its place and message), or one they ride in (ids and status only). */
export function requestExportRow(
  row: Stamped & { requesterPersonId: string; pickupPlace: string; message: string | null },
  subjectPersonId: string,
) {
  const own = row.requesterPersonId === subjectPersonId
  return {
    id: row.id,
    occurrenceId: row.occurrenceId,
    direction: row.direction,
    status: row.status,
    relation: own ? 'requester' : 'passenger',
    pickupPlace: own ? row.pickupPlace : null,
    message: own ? row.message : null,
    createdAt: row.createdAt.toISOString(),
  }
}

export function acknowledgementExportRow(row: { id: string; noticeVersion: string; acknowledgedAt: Date }) {
  return { id: row.id, noticeVersion: row.noticeVersion, acknowledgedAt: row.acknowledgedAt.toISOString() }
}
