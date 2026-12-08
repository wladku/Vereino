// The order of the coach's outline list by session date (`sortField=sessionDate`, training outlines spec M-O5; #1270):
// the session outlines from today on, the next one first; then the past ones, the most recent first; then the outlines
// attached to no session, the last changed first. The id breaks every tie, so two loads return the same order.

export type SessionOrderRow = {
  id: string
  /** The session's day (`YYYY-MM-DD`, club calendar) of a session outline, else null. */
  sessionDate: string | null
  /** The last change as an ISO timestamp, or null. */
  updatedAt: string | null
}

function rank(row: SessionOrderRow, today: string): number {
  if (row.sessionDate === null) return 2
  return row.sessionDate >= today ? 0 : 1
}

function compareText(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

/** Compares two rows in the list order for the club's calendar day `today` (`YYYY-MM-DD`). */
export function compareSessionOrder(a: SessionOrderRow, b: SessionOrderRow, today: string): number {
  const byRank = rank(a, today) - rank(b, today)
  if (byRank !== 0) return byRank
  let byKey = 0
  if (a.sessionDate !== null && b.sessionDate !== null) {
    byKey =
      a.sessionDate >= today ? compareText(a.sessionDate, b.sessionDate) : compareText(b.sessionDate, a.sessionDate)
  } else {
    byKey = compareText(b.updatedAt ?? '', a.updatedAt ?? '')
  }
  return byKey !== 0 ? byKey : compareText(a.id, b.id)
}

/** The ids of `rows` in the list order. */
export function sessionOrderedIds(rows: readonly SessionOrderRow[], today: string): string[] {
  return [...rows].sort((a, b) => compareSessionOrder(a, b, today)).map((row) => row.id)
}

/** The ids of page `page` (from 1) of `pageSize` rows. */
export function pageOfIds(ids: readonly string[], page: number, pageSize: number): string[] {
  return ids.slice((page - 1) * pageSize, page * pageSize)
}
