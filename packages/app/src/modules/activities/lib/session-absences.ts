// The absent children named under the count of "Running the session" (#1469): the coach's attendance list rows
// (`GET /api/activities/occurrences/{id}/attendance`, REQ-AN06) whose expectation is "no" — `absent` under
// `absence_only`, `declined` under `confirm` — the same participants the summary counts (guests are not counted), with
// the notice's category and never its note. Pure: the page passes the rows and the summary it already holds.

/** The summary bucket that counts the "no" answers of a kind. */
export type AbsenceSummary = { kind: 'absence_only' | 'confirm'; absent: number; declined: number }

/** The fields of one attendance list row this reads. */
export type AbsenceRowInput = {
  personId: string
  firstName: string | null
  lastName: string | null
  onRoster: boolean
  expectation: string
  absenceNotice?: { category: 'injury' | 'illness' | 'other' | null } | null
}

export type NamedAbsence = {
  personId: string
  /** The name as the attendance list shows it ("first last"), else the fallback. */
  name: string
  /** The notice's category; null for a notice without one or a plain "no" without a notice. */
  category: 'injury' | 'illness' | 'other' | null
}

/** How many participants said "no" per the summary: the block reads the list only when there is someone to name. */
export function absentCount(summary: AbsenceSummary): number {
  return summary.kind === 'absence_only' ? summary.absent : summary.declined
}

/** The participants the summary counts as absent, in the list's order. */
export function namedAbsences(rows: readonly AbsenceRowInput[], fallbackName: string): NamedAbsence[] {
  return rows
    .filter((row) => row.onRoster && (row.expectation === 'absent' || row.expectation === 'declined'))
    .map((row) => ({
      personId: row.personId,
      name: [row.firstName, row.lastName].filter(Boolean).join(' ') || fallbackName,
      category: row.absenceNotice?.category ?? null,
    }))
}
