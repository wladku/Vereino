// Pure rules of absence notices (absence notices spec *Domain Vocabulary and Business Rules*, DD-AN02, DD-AN03,
// DD-AN07; D-059; phase 1, #1420): the vocabulary, the date rules of a notice (kinds, the 180-day cap, no backdating),
// which sessions a notice covers, what applying and un-applying do to one attendance row, and the status table. Dates
// are club-zone `YYYY-MM-DD`; time is a parameter (S3.5); nothing here reads the database.
import { addDays, defineTransitions, type ActingRole, type CalendarDate } from '@vereino/core'

// --- Vocabulary ---

export const ABSENCE_CATEGORIES = ['injury', 'illness', 'other'] as const
export type AbsenceCategory = (typeof ABSENCE_CATEGORIES)[number]

export const ABSENCE_NOTICE_KINDS = ['session', 'range', 'open'] as const
export type AbsenceNoticeKind = (typeof ABSENCE_NOTICE_KINDS)[number]

export const ABSENCE_NOTICE_STATUSES = ['active', 'ended', 'withdrawn'] as const
export type AbsenceNoticeStatus = (typeof ABSENCE_NOTICE_STATUSES)[number]

export const ABSENCE_REPORTED_AS = ['self', 'guardian', 'staff'] as const
export type AbsenceReportedAs = (typeof ABSENCE_REPORTED_AS)[number]

/** The note and the withdrawal reason: at most this many characters (REQ-AN03). */
export const ABSENCE_NOTE_MAX = 200

/** A notice with an end date covers at most this many days after its start (Q-AN02). */
export const ABSENCE_RANGE_MAX_DAYS = 180

/** Who reported, from the grant the notice was authorized under. */
export function reportedAsFor(actingRole: ActingRole): AbsenceReportedAs {
  if (actingRole === 'self') return 'self'
  return actingRole === 'guardian' ? 'guardian' : 'staff'
}

// --- Status ---

/** `active` → `ended` ("back from …") or `withdrawn` (a mistake); both are terminal (409 `…_closed` afterwards). */
export const absenceNoticeTransitions = defineTransitions({
  states: ABSENCE_NOTICE_STATUSES,
  entry: ['active'],
  transitions: [
    ['active', 'ended'],
    ['active', 'withdrawn'],
  ],
  terminal: ['ended', 'withdrawn'],
})

// --- Dates ---

export type NoticeDates = {
  readonly kind: AbsenceNoticeKind
  readonly startsOn: CalendarDate
  readonly endsOn: CalendarDate | null
  readonly expectedReturnOn: CalendarDate | null
}

/** Why the dates of a notice are refused: 422 `…_invalid_range` or `…_past_start`. */
export type NoticeDatesProblem = 'invalid_range' | 'past_start'

function daysBetween(from: CalendarDate, to: CalendarDate): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/**
 * The date rules of a notice (spec *Kind*, `starts_on`, `ends_on`, `expected_return_on`): a `session` notice is one
 * day, a `range` ends on or after its start and at most 180 days later, an `open` notice has no end and its expected
 * return (optional) is after the start. The start is today or later (DD-AN03), unless `keepsStart` — an edit that
 * leaves the start of a notice already running unchanged.
 */
export function noticeDatesProblem(
  dates: NoticeDates,
  today: CalendarDate,
  keepsStart = false,
): NoticeDatesProblem | null {
  if (!keepsStart && dates.startsOn < today) return 'past_start'
  if (dates.kind === 'open') {
    if (dates.endsOn !== null) return 'invalid_range'
    if (dates.expectedReturnOn !== null && dates.expectedReturnOn <= dates.startsOn) return 'invalid_range'
    return null
  }
  if (dates.expectedReturnOn !== null || dates.endsOn === null) return 'invalid_range'
  if (dates.kind === 'session') return dates.endsOn === dates.startsOn ? null : 'invalid_range'
  if (dates.endsOn < dates.startsOn) return 'invalid_range'
  return daysBetween(dates.startsOn, dates.endsOn) > ABSENCE_RANGE_MAX_DAYS ? 'invalid_range' : null
}

/** Whether a club-zone date falls in the notice's range (both ends inclusive; no end = until further notice). */
export function rangeCovers(
  range: { startsOn: CalendarDate; endsOn: CalendarDate | null },
  date: CalendarDate,
): boolean {
  return date >= range.startsOn && (range.endsOn === null || date <= range.endsOn)
}

/**
 * The end a notice gets when the person is "back from" `backOn` (spec `activities.absence_notice.end`): the day
 * before, never later than the notice's own end. Null when `backOn` is not after the start (nothing would be left of
 * the notice: withdraw it instead, 422).
 */
export function endedOn(
  notice: { startsOn: CalendarDate; endsOn: CalendarDate | null },
  backOn: CalendarDate,
): CalendarDate | null {
  if (backOn <= notice.startsOn) return null
  const dayBefore = addDays(backOn, -1)
  return notice.endsOn !== null && notice.endsOn < dayBefore ? notice.endsOn : dayBefore
}

// --- Covered sessions ---

export type CandidateSession = {
  readonly id: string
  readonly groupId: string
  /** The series slot: the roster date (a moved session keeps it). */
  readonly occurrenceDate: CalendarDate
  /** The club-zone date the session starts on (a moved session's new day). */
  readonly startDate: CalendarDate
  readonly startAt: Date
  readonly status: string
}

export type ParticipantPeriod = {
  readonly groupId: string
  readonly validFrom: CalendarDate
  readonly validTo: CalendarDate | null
}

export type CoveredSessions = {
  /** Planned, not started sessions of the person's groups in the range, in start order. */
  readonly covered: string[]
  /** Sessions in the range that had already started (skipped silently, counted in the response). */
  readonly skippedStarted: string[]
}

/**
 * The covered sessions of a notice (spec *Covered session*): a planned session that starts, in the club's zone, on a
 * date in the range, of a group the person is a participant of on the session's roster date; one already started is
 * skipped and counted.
 */
export function coveredSessions(
  sessions: readonly CandidateSession[],
  periods: readonly ParticipantPeriod[],
  range: { startsOn: CalendarDate; endsOn: CalendarDate | null },
  now: Date,
): CoveredSessions {
  const covered: CandidateSession[] = []
  const skippedStarted: CandidateSession[] = []
  for (const session of sessions) {
    if (session.status !== 'planned' || !rangeCovers(range, session.startDate)) continue
    const member = periods.some(
      (period) =>
        period.groupId === session.groupId &&
        period.validFrom <= session.occurrenceDate &&
        (period.validTo === null || period.validTo >= session.occurrenceDate),
    )
    if (!member) continue
    if (session.startAt.getTime() > now.getTime()) covered.push(session)
    else skippedStarted.push(session)
  }
  const byStart = (a: CandidateSession, b: CandidateSession) =>
    a.startAt.getTime() - b.startAt.getTime() || a.id.localeCompare(b.id)
  return {
    covered: covered.sort(byStart).map((session) => session.id),
    skippedStarted: skippedStarted.sort(byStart).map((session) => session.id),
  }
}

// --- Applying and un-applying one row ---

export type NoticeRow = {
  readonly declared: 'yes' | 'no' | 'unknown'
  readonly declaredAt: Date | null
  readonly absenceNoticeId: string | null
  readonly actual: string | null
}

/**
 * What applying a notice does to the person's attendance row of a covered session (spec *Applying*, DD-AN07):
 * `write` the notice's "no"; `keep` a row that already holds it; `skip` a row another notice holds, one the coach has
 * marked, and one with a "yes" or "no" declared after `since` (the notice's creation) — a later, more specific answer.
 */
export function applyDecision(row: NoticeRow | null, noticeId: string, since: Date): 'write' | 'keep' | 'skip' {
  if (!row) return 'write'
  if (row.absenceNoticeId === noticeId) return 'keep'
  if (row.absenceNoticeId !== null || row.actual !== null) return 'skip'
  if (row.declared !== 'unknown' && row.declaredAt !== null && row.declaredAt.getTime() > since.getTime()) return 'skip'
  return 'write'
}

/**
 * Un-applying (spec *Un-applying*, DD-AN07): only a row still holding this notice's declaration goes back — any other
 * declaration of the row cleared the link — and never one the coach has marked.
 */
export function unapplies(row: NoticeRow, noticeId: string): boolean {
  return row.absenceNoticeId === noticeId && row.actual === null
}

/**
 * The `source` of a notice's declarations: `staff` when a coach, coordinator or administrator reported it (J-AN05; the
 * declaration share does not count it as a member's), `notice` otherwise.
 */
export function noticeSource(reportedAs: AbsenceReportedAs): 'notice' | 'staff' {
  return reportedAs === 'staff' ? 'staff' : 'notice'
}

/** Whether a notice is open on `today`: active and not past its end. */
export function isOpenNotice(
  notice: { status: AbsenceNoticeStatus; endsOn: CalendarDate | null },
  today: CalendarDate,
): boolean {
  return notice.status === 'active' && (notice.endsOn === null || notice.endsOn >= today)
}

// --- Phase 2: the coordinator's list, the coach's notice, reminders, retention, "All clubs" (#1421) ---

/** Days after a notice ends (or is withdrawn) before its category and note are cleared (Q-AN06, REQ-AN12). */
export const ABSENCE_RETENTION_DAYS = 30

/** A reporter is asked "is … back?" again at most this often while the notice stays open (Q-AN02, REQ-AN10). */
export const RETURN_CHECK_INTERVAL_DAYS = 7

/** The coach is told about a notice covering a session that starts within this many hours (DD-AN08, REQ-AN09). */
export const COACH_NOTICE_HOURS = 24

/** The coordinator's list counts the covered sessions of this many days ahead (J-AN03). */
export const COORDINATOR_LOOKAHEAD_DAYS = 14

const CATEGORY_RANK: Readonly<Record<AbsenceCategory, number>> = { injury: 0, illness: 1, other: 2 }

function categoryRank(category: AbsenceCategory | null): number {
  return category === null ? 3 : CATEGORY_RANK[category]
}

/**
 * The coordinator's order of a group's open notices (REQ-AN07, J-AN03): injuries first, then illness, then other (a
 * cleared category last); within one category the longest-running first, then by id for a stable page.
 */
export function compareForCoordinator(
  a: { category: AbsenceCategory | null; startsOn: CalendarDate; id: string },
  b: { category: AbsenceCategory | null; startsOn: CalendarDate; id: string },
): number {
  return (
    categoryRank(a.category) - categoryRank(b.category) ||
    a.startsOn.localeCompare(b.startsOn) ||
    a.id.localeCompare(b.id)
  )
}

/** Whether a covered session is close enough for its coach to be told now: it starts after `now`, within 24 hours. */
export function coachNoticeDue(startAt: Date, now: Date): boolean {
  const lead = startAt.getTime() - now.getTime()
  return lead > 0 && lead <= COACH_NOTICE_HOURS * 60 * 60 * 1000
}

/**
 * Who runs a session for the coach's notice (REQ-AN09): its assigned coach; without one, the group's coaches and
 * assistants on the session's roster.
 */
export function sessionLeaderIds(
  coachPersonId: string | null,
  roster: readonly { personId: string; role: string }[],
): string[] {
  if (coachPersonId) return [coachPersonId]
  const leaders = roster.filter((member) => member.role === 'coach' || member.role === 'assistant')
  return [...new Set(leaders.map((member) => member.personId))].sort()
}

/**
 * Whether the reporter is asked "is … back?" today (REQ-AN10, J-AN04): an active notice until further notice whose
 * expected return has come, not asked since that date, or asked a week or more ago. An open notice never ends by
 * itself (Q-AN02).
 */
export function returnCheckDue(
  notice: {
    status: AbsenceNoticeStatus
    endsOn: CalendarDate | null
    expectedReturnOn: CalendarDate | null
    lastRemindedOn: CalendarDate | null
  },
  today: CalendarDate,
): boolean {
  if (notice.status !== 'active' || notice.endsOn !== null || notice.expectedReturnOn === null) return false
  if (notice.expectedReturnOn > today) return false
  const last = notice.lastRemindedOn
  return last === null || last < notice.expectedReturnOn || addDays(last, RETURN_CHECK_INTERVAL_DAYS) <= today
}

/**
 * The day a notice ended for retention (REQ-AN12): a withdrawn notice on the day it was withdrawn, any other on its last
 * day; null while it is open-ended and active (never cleared while open).
 */
export function retentionEndOn(notice: {
  status: AbsenceNoticeStatus
  endsOn: CalendarDate | null
  closedOn: CalendarDate | null
}): CalendarDate | null {
  if (notice.status === 'withdrawn') return notice.closedOn ?? notice.endsOn
  return notice.endsOn
}

/** Whether the category and the note of a notice are cleared today: more than `days` days after it ended. */
export function retentionDue(
  notice: { status: AbsenceNoticeStatus; endsOn: CalendarDate | null; closedOn: CalendarDate | null },
  today: CalendarDate,
  days: number = ABSENCE_RETENTION_DAYS,
): boolean {
  const end = retentionEndOn(notice)
  return end !== null && addDays(end, days) < today
}

/**
 * Whether a person still has to answer a session in "All clubs" (REQ-AN11): they may declare and hold no answer — no
 * declaration, or one back at "no answer" (a notice that no longer covers the session leaves `unknown`). A session a
 * notice covers holds its "no" and is never "to declare".
 */
export function awaitsDeclaration(person: {
  canDeclare: boolean
  declaration: { declared: string; absenceNoticeId: string | null } | null
}): boolean {
  if (!person.canDeclare) return false
  const declaration = person.declaration
  return declaration === null || (declaration.declared === 'unknown' && declaration.absenceNoticeId === null)
}

/** What a staff read of a note is logged against in `activities_contact_access_log`: one session or one group. */
export type NoteReadReference = { occurrenceId: string; groupId: null } | { occurrenceId: null; groupId: string }

/**
 * The session or group a staff read of a notice's note is logged against (DD-AN06; #1873): the session the read came
 * from, else the notice's own session, else the group whose grant let the reader in, else the first of the person's
 * groups (in the notice's range, then of any time). Never the notice's own id, which names no session; null when the
 * person was never a participant of any group, so no reference exists and the note is not read.
 */
export function noteReadReference(input: {
  readOccurrenceId: string | null
  noticeOccurrenceId: string | null
  grantGroupId: string | null
  groupIds: readonly string[]
}): NoteReadReference | null {
  const occurrenceId = input.readOccurrenceId ?? input.noticeOccurrenceId
  if (occurrenceId) return { occurrenceId, groupId: null }
  const groupId = input.grantGroupId ?? input.groupIds[0] ?? null
  return groupId ? { occurrenceId: null, groupId } : null
}
