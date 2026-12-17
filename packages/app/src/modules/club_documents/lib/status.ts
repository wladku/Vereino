// Who is confirmed, missing or has nobody to confirm (participation declarations spec *Domain Vocabulary* → In scope,
// Current, No confirmer; DD-PD03, DD-PD05; #1697). Let V* be the highest published version that asks again (version 1
// always asks): a subject is `confirmed` when a confirmation of a version numbered V* or higher exists, otherwise
// `missing`, or `no_confirmer` when the confirmer rule finds nobody. A document asks while it is published and today
// is not past its `valid_until`; `valid_from` is only shown. Pure: the versions, confirmations and memberships are
// passed in.
import type { CalendarDate } from '@vereino/core'
import type { DocumentScope, DocumentStatus } from './documents'

export type SubjectState = 'confirmed' | 'missing' | 'no_confirmer'

/** The lowest version number a current confirmation must have: V*, the highest version that asks again (≥ 1). */
export function askingFloor(versions: ReadonlyArray<{ number: number; asksAgain: boolean }>): number {
  let floor = 1
  for (const version of versions) if (version.asksAgain && version.number > floor) floor = version.number
  return floor
}

/** Whether the document asks anyone to confirm today: published and not past its `valid_until`. */
export function isAsking(
  document: { status: DocumentStatus; validUntil: string | null },
  today: CalendarDate,
): boolean {
  return document.status === 'published' && (document.validUntil === null || today <= document.validUntil)
}

/** The newest current confirmation of a subject (a version at or above the floor), or null. */
export function currentConfirmation<T extends { versionNumber: number; confirmedAt: Date }>(
  confirmations: readonly T[],
  floor: number,
): T | null {
  let found: T | null = null
  for (const row of confirmations) {
    if (row.versionNumber < floor) continue
    if (!found || row.confirmedAt.getTime() > found.confirmedAt.getTime()) found = row
  }
  return found
}

/** The state of one subject: confirmed by a current confirmation, else missing, or no confirmer. */
export function subjectState(hasCurrent: boolean, confirmerCount: number): SubjectState {
  if (hasCurrent) return 'confirmed'
  return confirmerCount > 0 ? 'missing' : 'no_confirmer'
}

/** A participant membership of a subject today: its group and that group's section. */
export type SubjectMembership = { groupId: string; sectionId: string }

/** Whether a document's scope covers a subject with these participant memberships (club: any group of the club). */
export function scopeCovers(
  scope: Pick<DocumentScope, 'scopeKind'> & { sectionId?: string | null; groupId?: string | null },
  memberships: readonly SubjectMembership[],
): boolean {
  if (scope.scopeKind === 'club') return memberships.length > 0
  if (scope.scopeKind === 'section') return memberships.some((row) => row.sectionId === scope.sectionId)
  return memberships.some((row) => row.groupId === scope.groupId)
}

/** The state counts of a status list, for the panel list and the publish preview. */
export function stateCounts(states: readonly SubjectState[]): Record<SubjectState, number> {
  const counts: Record<SubjectState, number> = { confirmed: 0, missing: 0, no_confirmer: 0 }
  for (const state of states) counts[state] += 1
  return counts
}
