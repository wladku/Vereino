// Who may confirm a document for whom (participation declarations spec *Domain Vocabulary* → Confirmer, No confirmer,
// Coming of age; REQ-PD05, DD-PD06, Q-PD02, Q-PD03; #1697). For a subject who is 18 or older today: the subject
// themself. Otherwise — under 18, or no birth date recorded — any guardian with an active guardianship. A ward with an
// own account (16–17) reads but never confirms for themself. Staff confirm only through channel `paper` (phase 2).
// Pure: the birth date, the guardians and today are passed in.
import { isAdultOn, isCalendarDate, type CalendarDate } from '@vereino/core'

export type ConfirmerRole = 'guardian' | 'self'

/** Whether the subject confirms for themself today (18 or older; a missing or malformed birth date never does). */
export function confirmsForSelf(birthDate: string | null | undefined, today: CalendarDate): boolean {
  const date = birthDate ? birthDate.slice(0, 10) : null
  return date !== null && isCalendarDate(date) && isAdultOn(date, today)
}

/** The persons who may confirm for the subject today: the subject (adult) or the active guardians (minor). */
export function confirmersOf(
  subject: { personId: string; birthDate: string | null },
  activeGuardianIds: readonly string[],
  today: CalendarDate,
): string[] {
  if (confirmsForSelf(subject.birthDate, today)) return [subject.personId]
  return [...new Set(activeGuardianIds)].filter((id) => id !== subject.personId)
}

/**
 * The role in which `callerPersonId` may confirm for the subject today, or null (403 `club_documents_not_confirmer`):
 * `self` for an adult subject who is the caller, `guardian` for a minor subject whose active guardians include the
 * caller. A minor never confirms for themself, and nobody confirms for another adult.
 */
export function confirmerRole(
  callerPersonId: string,
  subject: { personId: string; birthDate: string | null },
  activeGuardianIds: readonly string[],
  today: CalendarDate,
): ConfirmerRole | null {
  if (confirmsForSelf(subject.birthDate, today)) return subject.personId === callerPersonId ? 'self' : null
  if (subject.personId === callerPersonId) return null
  return activeGuardianIds.includes(callerPersonId) ? 'guardian' : null
}
