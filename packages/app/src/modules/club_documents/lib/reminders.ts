// The reminder rate limit (participation declarations spec *Events* → reminders, DD-PD12, Q-PD05; #1697): one
// dispatch per document and recipient within any 3 days, the reminder at publish included. The idempotency key of a
// reminder is `club_documents:remind:{documentId}:{recipientPersonId}:{date}` (the club-zone date), so the keys of
// today and the two days before tell whether a recipient was reminded within the window — no table of its own. Pure.
import { addDays, type CalendarDate } from '@vereino/core'

/** Days in the rolling window: today and the two days before. */
export const REMINDER_WINDOW_DAYS = 3

export function reminderKey(documentId: string, recipientPersonId: string, date: CalendarDate): string {
  return `club_documents:remind:${documentId}:${recipientPersonId}:${date}`
}

/** The keys of the window ending today, newest first. */
export function windowKeys(documentId: string, recipientPersonId: string, today: CalendarDate): string[] {
  return Array.from({ length: REMINDER_WINDOW_DAYS }, (_, back) =>
    reminderKey(documentId, recipientPersonId, addDays(today, -back)),
  )
}

/** The recipients among `recipientIds` with no key of the window in `existing`: those who may be reminded today. */
export function recipientsToRemind(
  documentId: string,
  recipientIds: readonly string[],
  today: CalendarDate,
  existing: ReadonlySet<string>,
): string[] {
  return [...new Set(recipientIds)].filter((id) => windowKeys(documentId, id, today).every((key) => !existing.has(key)))
}

/** The first date a recipient reminded on `lastDate` may be reminded again. */
export function nextAllowedDate(lastDate: CalendarDate): CalendarDate {
  return addDays(lastDate, REMINDER_WINDOW_DAYS)
}

/**
 * When "Remind" can send next (phase 2, J-PD04; #1698): null while nobody is to be reminded or at least one recipient
 * may be reminded today; otherwise the first date one of them may be reminded again (their newest key of the window
 * plus 3 days).
 */
export function nextAllowedOn(
  documentId: string,
  recipientIds: readonly string[],
  today: CalendarDate,
  existing: ReadonlySet<string>,
): CalendarDate | null {
  let earliest: CalendarDate | null = null
  for (const id of new Set(recipientIds)) {
    const lastKey = windowKeys(documentId, id, today).find((key) => existing.has(key))
    if (!lastKey) return null
    const next = nextAllowedDate(lastKey.slice(lastKey.lastIndexOf(':') + 1))
    if (earliest === null || next < earliest) earliest = next
  }
  return earliest
}
