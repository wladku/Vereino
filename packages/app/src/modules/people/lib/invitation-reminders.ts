// The one reminder to a family that has not joined (family invitations spec phase 3, REQ-FI05, DD-FI05, DD-FI07,
// DD-FI08; #1848). Pure: the service reads the club setting, the pending list, the dispatch keys and the live links, and
// decides here.
import { addDays, type CalendarDate } from '@vereino/core'

/**
 * The catch-up window after the N days (DD-FI08): a guardian invited more than N + 14 days ago is never reminded, so
 * the first night after deployment does not remind every old invitation, and a club job that missed some nights still
 * catches up. It outlives the 7-day personal link, so a guardian is reminded once the link a coach shared has died.
 */
export const INVITATION_REMINDER_CATCH_UP_DAYS = 14

/** The dispatch key that marks the one reminder of a person as sent (DD-FI05); never deleted while the club exists. */
export function invitationReminderKey(personId: string): string {
  return `people:invitation-reminder:${personId}`
}

/**
 * The production switch `VEREINO_INVITATION_REMINDERS` (spec *Rollout*; Q-FI06 with the lawyer): only `on` (any case)
 * sends; anything else leaves the job counting without sending.
 */
export function invitationRemindersOn(env: Readonly<Record<string, string | undefined>>): boolean {
  return (env.VEREINO_INVITATION_REMINDERS ?? '').trim().toLowerCase() === 'on'
}

/**
 * How long after the account was created a link still counts as the one the first invitation e-mail carried (#2049):
 * `people.persons.create_account` issues it in the same command, seconds after the platform user.
 */
export const FIRST_INVITATION_LINK_WINDOW_MS = 10 * 60 * 1000

/**
 * Whether the guardian's live personal invitation link holds the reminder back (`liveLink` of
 * `invitationReminderDecision`): a link staff handed over or sent again is not replaced, and a link the guardian has
 * started (`usedCount` above 0: a password setup under way) is not ended. The unstarted link of the first invitation
 * e-mail (#2049: issued within `FIRST_INVITATION_LINK_WINDOW_MS` of the account, `invitedAt`) does not hold it back, so
 * the reminder still comes on day N, before that link dies. No live link (`null`) holds nothing back.
 */
export function liveLinkHoldsReminder(
  link: { createdAt: Date; usedCount: number } | null,
  invitedAt: Date,
): boolean {
  if (!link) return false
  if (link.usedCount > 0) return true
  return Math.abs(link.createdAt.getTime() - invitedAt.getTime()) > FIRST_INVITATION_LINK_WINDOW_MS
}

/** Why a pending guardian gets no reminder this run. */
export type InvitationReminderSkip = 'off' | 'outside_window' | 'sent' | 'live_link'

export type InvitationReminderDecision = { due: true } | { due: false; reason: InvitationReminderSkip }

/**
 * Whether a guardian on the club's pending list is due for the one reminder on `today` (the club's date), in order:
 * the club setting N (`invitation_reminder_days`) is 0 → `off`; the invitation day (`invitedOn`, the platform user's
 * creation day in the club's zone, DD-FI07) lies outside `today − (N + 14) … today − N` → `outside_window`; a reminder
 * was already sent (`reminded`, the dispatch key exists) → `sent`; the guardian holds a live personal invitation link
 * that holds the reminder back (`liveLinkHoldsReminder`: a link staff just handed over is not replaced, and a password
 * setup under way is not ended) → `live_link`. Otherwise due.
 */
export function invitationReminderDecision(input: {
  days: number
  invitedOn: CalendarDate
  today: CalendarDate
  reminded: boolean
  liveLink: boolean
}): InvitationReminderDecision {
  if (input.days <= 0) return { due: false, reason: 'off' }
  const latest = addDays(input.today, -input.days)
  const earliest = addDays(latest, -INVITATION_REMINDER_CATCH_UP_DAYS)
  if (input.invitedOn > latest || input.invitedOn < earliest) return { due: false, reason: 'outside_window' }
  if (input.reminded) return { due: false, reason: 'sent' }
  if (input.liveLink) return { due: false, reason: 'live_link' }
  return { due: true }
}
