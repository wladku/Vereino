// Pure rules of `duties` (volunteer duty spec *Domain Vocabulary and Business Rules*; #1126): statuses, the sign-up
// transition table, the slot window and its shift after a session move, capacity arithmetic, the overlap rule, the
// withdrawal cut-off, the retention cutoff, the volunteers' names and the dispatch idempotency keys. Time is a parameter
// (engineering standards S3.5).
import { addCalendarDays, calendarDateInZone, zonedInstant } from '@vereino/core'

/**
 * The instance switch (Q-VD04, #1263): duties work on an instance only while `VEREINO_DUTIES` is set to a true token.
 * Off, duties are inactive for every club whatever its own setting says, and no club can switch them on; a club's
 * stored setting is kept and takes effect again once the switch is set. Production keeps it off until the lawyer
 * answers Q-VD04; staging and the integration runner turn it on.
 */
export const DUTIES_ENV = 'VEREINO_DUTIES'

const TRUE_TOKENS = new Set(['1', 'true', 'yes', 'on'])

/** Whether the instance switch is on (`1`, `true`, `yes` or `on`, case and spaces ignored; anything else is off). */
export function dutiesInstanceEnabled(env: Readonly<Record<string, string | undefined>>): boolean {
  return TRUE_TOKENS.has((env[DUTIES_ENV] ?? '').trim().toLowerCase())
}

export const SLOT_STATUSES = ['open', 'cancelled', 'closed'] as const
export type SlotStatus = (typeof SLOT_STATUSES)[number]

/** The audiences of a slot on one session. */
export const AUDIENCES = ['group', 'section'] as const
export type Audience = (typeof AUDIENCES)[number]

/**
 * Every audience a slot row holds: `event` is the audience of a slot on a club event as a whole (phase 5, REQ-VD16,
 * #1130): the people of all the parts' groups.
 */
export const SLOT_AUDIENCES = [...AUDIENCES, 'event'] as const
export type SlotAudience = (typeof SLOT_AUDIENCES)[number]

/**
 * The audience a slot gets, or null when it does not fit the slot's target: a slot on a session takes `group` (the
 * default) or `section`, a slot on a club event as a whole takes `event` only (400 `duties_audience_invalid`).
 */
export function audienceFor(target: 'session' | 'event', audience: SlotAudience | undefined): SlotAudience | null {
  if (target === 'event') return audience === undefined || audience === 'event' ? 'event' : null
  if (audience === undefined) return 'group'
  return audience === 'event' ? null : audience
}

export const SIGNUP_STATUSES = [
  'proposed',
  'confirmed',
  'swap_requested',
  'withdrawn',
  'declined',
  'expired',
  'released',
  'swapped',
  'cancelled',
] as const
export type SignupStatus = (typeof SIGNUP_STATUSES)[number]

/** The statuses that hold a place (vocabulary *Capacity*). */
export const ACTIVE_SIGNUP_STATUSES: readonly SignupStatus[] = ['proposed', 'confirmed', 'swap_requested']

export const NAME_MAX = 60
export const NOTES_MAX = 300
export const CAPACITY_MIN = 1
export const CAPACITY_MAX = 20
export const CUTOFF_HOURS_MIN = 0
export const CUTOFF_HOURS_MAX = 168
export const DEFAULT_CUTOFF_HOURS = 24
/** A slot may begin this long before the session's start and end this long after its end; no slot is longer. */
export const WINDOW_MARGIN_HOURS = 12
/** Q-VD05 (owner, 2026-12-03): slots and their sign-ups are deleted this many months after the slot ended. */
export const DUTY_RETENTION_MONTHS = 13
/** The shortest window a shifted slot keeps when the clamp to the session's end would leave none. */
export const MIN_SHIFTED_MINUTES = 15

const HOUR = 3_600_000

export function isActiveStatus(status: string): boolean {
  return (ACTIVE_SIGNUP_STATUSES as readonly string[]).includes(status)
}

export type SignupAction = 'withdraw' | 'release' | 'cancel' | 'request_swap' | 'swap' | 'accept' | 'decline' | 'expire'

/** The statuses each action starts from; anything else is `duties_invalid_transition`. */
export const SIGNUP_TRANSITIONS: Readonly<Record<SignupAction, { from: readonly SignupStatus[]; to: SignupStatus }>> = {
  withdraw: { from: ['confirmed'], to: 'withdrawn' },
  release: { from: ['proposed', 'confirmed', 'swap_requested'], to: 'released' },
  cancel: { from: ['proposed', 'confirmed', 'swap_requested'], to: 'cancelled' },
  // Phase 3 (REQ-VD11, #1128): after the cut-off a volunteer asks for a swap (the place stays held); a take-over ends
  // the request as `swapped`.
  request_swap: { from: ['confirmed'], to: 'swap_requested' },
  swap: { from: ['swap_requested'], to: 'swapped' },
  // Phase 4 (REQ-VD14, #1129): staff assign a person (`proposed`, the place held); the person accepts or declines, or the
  // assignment expires unanswered.
  accept: { from: ['proposed'], to: 'confirmed' },
  decline: { from: ['proposed'], to: 'declined' },
  expire: { from: ['proposed'], to: 'expired' },
}

/** The status an action leads to, or null when the sign-up's status does not allow it. */
export function transition(status: string, action: SignupAction): SignupStatus | null {
  const rule = SIGNUP_TRANSITIONS[action]
  return (rule.from as readonly string[]).includes(status) ? rule.to : null
}

export type Window = { startsAt: Date; endsAt: Date }
export type SessionWindow = { startAt: Date; endAt: Date }

/** The default window of a new slot: the session's own start and end. */
export function defaultWindow(session: SessionWindow): Window {
  return { startsAt: new Date(session.startAt), endsAt: new Date(session.endAt) }
}

/**
 * Vocabulary *Slot window*: `startsAt < endsAt`, at most 12 h long, beginning no earlier than 12 h before the session's
 * start and ending no later than 12 h after its end. True when the window breaks the rule.
 */
export function windowProblem(window: Window, session: SessionWindow): boolean {
  const start = window.startsAt.getTime()
  const end = window.endsAt.getTime()
  if (Number.isNaN(start) || Number.isNaN(end) || start >= end) return true
  if (end - start > WINDOW_MARGIN_HOURS * HOUR) return true
  if (start < session.startAt.getTime() - WINDOW_MARGIN_HOURS * HOUR) return true
  return end > session.endAt.getTime() + WINDOW_MARGIN_HOURS * HOUR
}

/**
 * The window of a slot after its session moved (vocabulary *Transitions*): shifted by the start's offset and clamped to
 * the new session's end plus 12 h; a clamp that would leave nothing keeps the shortest window before that end.
 */
export function shiftedWindow(window: Window, before: SessionWindow, after: SessionWindow): Window {
  const offset = after.startAt.getTime() - before.startAt.getTime()
  const maxEnd = after.endAt.getTime() + WINDOW_MARGIN_HOURS * HOUR
  const end = Math.min(window.endsAt.getTime() + offset, maxEnd)
  const start = Math.min(window.startsAt.getTime() + offset, end - MIN_SHIFTED_MINUTES * 60_000)
  return { startsAt: new Date(start), endsAt: new Date(end) }
}

/**
 * The window of a club event as a whole (REQ-VD16): the earliest start and the latest end of its planned part sessions;
 * null when no part session is planned (the event takes no new slot, and its open slots are cancelled).
 */
export function eventWindow(
  sessions: readonly { status: string; startAt: string | Date; endAt: string | Date }[],
): SessionWindow | null {
  let startAt: Date | null = null
  let endAt: Date | null = null
  for (const session of sessions) {
    if (session.status !== 'planned') continue
    const start = new Date(session.startAt)
    const end = new Date(session.endAt)
    if (!startAt || start.getTime() < startAt.getTime()) startAt = start
    if (!endAt || end.getTime() > endAt.getTime()) endAt = end
  }
  return startAt && endAt ? { startAt, endAt } : null
}

/** Whether two windows share any instant (`[startsAt, endsAt)`). */
export function windowsOverlap(a: Window, b: Window): boolean {
  return a.startsAt.getTime() < b.endsAt.getTime() && b.startsAt.getTime() < a.endsAt.getTime()
}

export function freePlaces(capacity: number, taken: number): number {
  return Math.max(0, capacity - taken)
}

/** True when a new `capacity` would drop below the places already taken (409 `duties_capacity_below_taken`). */
export function capacityBelowTaken(capacity: number, taken: number): boolean {
  return capacity < taken
}

/** Vocabulary *Open slot*: open, its session planned and the slot not started (writes after it: 409). */
export function slotOpen(slot: { status: string; startsAt: Date }, sessionStatus: string | null, now: Date): boolean {
  return slot.status === 'open' && sessionStatus === 'planned' && now.getTime() < slot.startsAt.getTime()
}

/** The instant after which a volunteer can no longer withdraw: the slot's start minus the club's cut-off. */
export function cutoffAt(startsAt: Date, cutoffHours: number): Date {
  return new Date(startsAt.getTime() - cutoffHours * HOUR)
}

/**
 * Vocabulary *Cut-off*: a volunteer withdraws freely until the cut-off; a slot moved after the sign-up lifts the cut-off
 * until its new start. True while the cut-off has passed.
 */
export function afterCutoff(input: {
  startsAt: Date
  cutoffHours: number
  movedAt: Date | null
  signedUpAt: Date
  now: Date
}): boolean {
  if (input.movedAt && input.movedAt.getTime() > input.signedUpAt.getTime()) return false
  return input.now.getTime() >= cutoffAt(input.startsAt, input.cutoffHours).getTime()
}

/** Q-VD05: rows of slots that ended before this instant are deleted (13 calendar months before `now`, UTC). */
export function retentionCutoff(now: Date): Date {
  const cutoff = new Date(now.getTime())
  cutoff.setUTCMonth(cutoff.getUTCMonth() - DUTY_RETENTION_MONTHS)
  return cutoff
}

/** A trimmed text, or null when it is blank. */
export function blankToNull(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim()
  return trimmed.length > 0 ? trimmed : null
}

/** "Anna K." — the name other members see (VD-D04, DD-29). */
export function shortName(firstName: string, lastName: string): string {
  const first = firstName.trim().replace(/\s+/g, ' ')
  const initial = lastName.trim().charAt(0)
  if (!first) return initial ? `${initial.toUpperCase()}.` : '—'
  return initial ? `${first} ${initial.toUpperCase()}.` : first
}

/** The full name the session's staff see. */
export function fullName(firstName: string, lastName: string): string {
  return `${firstName} ${lastName}`.trim().replace(/\s+/g, ' ') || '—'
}

/** The dispatch idempotency key of a notice: kind, record and the version that caused it. */
export function noticeKey(kind: string, id: string, version: Date | string): string {
  const stamp = typeof version === 'string' ? new Date(version).getTime() : version.getTime()
  return `duties:${kind}:${id}:${String(stamp)}`
}

/**
 * The page a notice links to: the session page's "Dyżury" section; Today for a slot on a club event as a whole (its
 * volunteers come from different parts, and each may open only their own part's page).
 */
export function sessionDutiesPath(occurrenceId: string | null): string {
  return occurrenceId ? `/club/occurrences/${occurrenceId}#duties` : '/club'
}

// --- Phase 3 (REQ-VD12, REQ-VD13; #1128): reminders, the "still unfilled" notice, help requests, the unfilled view ---

/** Q-VD08: the day-before reminder goes at this club-zone time on the day before the duty; no club setting. */
export const DAY_BEFORE_REMINDER_TIME = '18:00'
/** The second reminder goes this many hours before the duty's start. */
export const SOON_REMINDER_HOURS = 2
/** The coordinators and the coach are told once when a slot is still unfilled this many hours before its start. */
export const UNFILLED_NOTICE_HOURS = 24
/** "Poproś o pomoc" goes at most once per slot in this many hours (429 `duties_help_too_soon`). */
export const HELP_REQUEST_INTERVAL_HOURS = 6
/** The unfilled view (S-D2) looks this many days ahead at most. */
export const OPEN_VIEW_DAYS_MAX = 14
/** How far ahead the 15-minute tick looks for slots: past the longest lead (18:00 the day before a late start). */
export const TICK_LOOKAHEAD_HOURS = 36

export type ReminderKind = 'reminder_day' | 'reminder_soon'

/** The instant of the day-before reminder: 18:00 club time on the calendar day before the duty's club-zone date. */
export function dayBeforeReminderAt(startsAt: Date, timeZone: string): Date {
  const day = addCalendarDays(calendarDateInZone(startsAt, timeZone), -1)
  return zonedInstant(day, DAY_BEFORE_REMINDER_TIME, timeZone)
}

export function soonReminderAt(startsAt: Date): Date {
  return new Date(startsAt.getTime() - SOON_REMINDER_HOURS * HOUR)
}

/**
 * The reminder a volunteer is due at `now`, or null: the 2-hour one from 2 h before the start until the start; the
 * day-before one from 18:00 the day before until the 2-hour one takes over (a volunteer who joins late gets only what is
 * still ahead). The dispatch key makes each go once per slot start.
 */
export function dueReminder(startsAt: Date, timeZone: string, now: Date): ReminderKind | null {
  const at = now.getTime()
  if (at >= startsAt.getTime()) return null
  if (at >= soonReminderAt(startsAt).getTime()) return 'reminder_soon'
  if (at >= dayBeforeReminderAt(startsAt, timeZone).getTime()) return 'reminder_day'
  return null
}

/** True while a slot with free places is within 24 h of its start (the one "still unfilled" notice). */
export function unfilledNoticeDue(slot: { startsAt: Date; capacity: number; taken: number }, now: Date): boolean {
  const at = now.getTime()
  const start = slot.startsAt.getTime()
  return slot.taken < slot.capacity && at < start && at >= start - UNFILLED_NOTICE_HOURS * HOUR
}

/** The first instant a new help request for the slot may go (null: now). */
export function nextHelpRequestAt(lastHelpRequestAt: Date | null): Date | null {
  return lastHelpRequestAt ? new Date(lastHelpRequestAt.getTime() + HELP_REQUEST_INTERVAL_HOURS * HOUR) : null
}

/** True while the last help request for the slot is less than 6 h old. */
export function helpTooSoon(lastHelpRequestAt: Date | null, now: Date): boolean {
  const next = nextHelpRequestAt(lastHelpRequestAt)
  return next !== null && now.getTime() < next.getTime()
}

// --- Phase 4 (REQ-VD14, VD-D10, Q-VD11; #1129): assignments with acceptance ---

/** Q-VD11 (default applied 2026-12-03, #1079): an assignment made after the cut-off still waits this long. */
export const ASSIGNMENT_WAIT_HOURS = 12

/**
 * VD-D10: an assignment expires at `min(slot start, max(cut-off, assigned + 12 h))` — at the cut-off when it was made
 * well before it, 12 hours after it when made later, never after the slot starts.
 */
export function assignmentExpiresAt(input: { startsAt: Date; cutoffHours: number; assignedAt: Date }): Date {
  const cutoff = cutoffAt(input.startsAt, input.cutoffHours).getTime()
  const wait = input.assignedAt.getTime() + ASSIGNMENT_WAIT_HOURS * HOUR
  return new Date(Math.min(input.startsAt.getTime(), Math.max(cutoff, wait)))
}

/** True once an unanswered assignment has expired: its own deadline, or the slot's start (a move may bring it closer). */
export function assignmentExpired(assignment: { expiresAt: Date | null; slotStartsAt: Date }, now: Date): boolean {
  const deadline = Math.min(
    assignment.expiresAt ? assignment.expiresAt.getTime() : Number.POSITIVE_INFINITY,
    assignment.slotStartsAt.getTime(),
  )
  return now.getTime() >= deadline
}
