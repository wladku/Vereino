// The reminders of a pilot's end (pilot register spec *Domain Vocabulary* → Reminder, DD-PR07, REQ-PR08; Q-PR08; #995).
// Pure rules: which reminder is due on the club's "today", the dispatch idempotency keys, and the two operator
// addresses from the environment (`VEREINO_OPERATOR_EMAIL` receives the operator copy; `VEREINO_OPERATOR_CONTACT_EMAIL`
// is the contact shown to clubs).
import type { PilotStatus } from './status'

export const REMINDER_DAYS = [30, 7] as const

export type ReminderDays = (typeof REMINDER_DAYS)[number]

export type ReminderState = {
  status: PilotStatus
  /** `end − today` in days (0 on the last day, negative after it); null without an end. */
  daysLeft: number | null
  reminder30SentAt: Date | null
  reminder7SentAt: Date | null
}

type Env = Readonly<Record<string, string | undefined>>

/**
 * The reminder due today, or null. Only while the status is `pilot` or `deciding` and the end is not passed; the
 * 7-day reminder from 7 days before the end, the 30-day one from 30 days before while more than 7 days remain (a late
 * job sends only the reminder that still fits); each once per end date (the timestamps are cleared when the end
 * changes).
 */
export function dueReminder(state: ReminderState): ReminderDays | null {
  if (state.status !== 'pilot' && state.status !== 'deciding') return null
  const left = state.daysLeft
  if (left === null || left < 0) return null
  if (left <= 7) return state.reminder7SentAt ? null : 7
  if (left <= 30) return state.reminder30SentAt ? null : 30
  return null
}

/** The row field that records a sent reminder. */
export function reminderSentField(days: ReminderDays): 'reminder30SentAt' | 'reminder7SentAt' {
  return days === 30 ? 'reminder30SentAt' : 'reminder7SentAt'
}

/** The dispatch idempotency key: `pilot:<club org>:<end>:<days>`, with `:operator` for the operator's copy. */
export function reminderKey(
  clubOrganizationId: string,
  endDate: string,
  days: ReminderDays,
  recipient: 'club' | 'operator',
): string {
  const key = `pilot:${clubOrganizationId}:${endDate}:${String(days)}`
  return recipient === 'operator' ? `${key}:operator` : key
}

function addressOf(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  return /^[^\s@]+@[^\s@]+$/.test(trimmed) ? trimmed : null
}

/** `VEREINO_OPERATOR_EMAIL`: where the operator's reminder copy goes; null (skipped and logged) when unset. */
export function operatorReminderAddress(env: Env): string | null {
  return addressOf(env.VEREINO_OPERATOR_EMAIL)
}

/** `VEREINO_OPERATOR_CONTACT_EMAIL`: the contact a club sees in the reminders, the banner and the settings. */
export function operatorContactAddress(env: Env): string | null {
  return addressOf(env.VEREINO_OPERATOR_CONTACT_EMAIL)
}
