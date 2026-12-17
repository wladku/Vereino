// The `club_documents` part of the person data export (participation declarations spec REQ-PD12, *Reuse* row "Person
// data export"; #1697): the subject's confirmations with the document title and the version — ids, roles, channels and
// times only, never the note or another person's name. Pure: the rows are passed in.

export const CLUB_DOCUMENTS_EXPORT_MODULE = 'club_documents' as const
/** RoPA A1 — membership register (`docs/compliance/ropa.md`): the documents a member or guardian confirmed (Q-PD14). */
export const CLUB_DOCUMENTS_EXPORT_ACTIVITY = 'A1' as const

export function confirmationExportRow(
  row: {
    id: string
    documentId: string
    versionId: string
    versionNumber: number
    bodySha256: string
    byRole?: string | null
    channel: string
    confirmedAt: Date
    recordedAt: Date
    locale: string
  },
  title: string | null,
) {
  return {
    id: row.id,
    documentId: row.documentId,
    documentTitle: title,
    versionId: row.versionId,
    versionNumber: row.versionNumber,
    bodySha256: row.bodySha256,
    byRole: row.byRole ?? null,
    channel: row.channel,
    confirmedAt: row.confirmedAt.toISOString(),
    recordedAt: row.recordedAt.toISOString(),
    locale: row.locale,
  }
}
