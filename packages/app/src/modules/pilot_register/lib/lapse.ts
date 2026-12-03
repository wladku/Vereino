// The lapse rule of a pilot that ended without a decision (pilot register spec *Proposed Solution* 8, *Domain
// Vocabulary* → Lapse switch, Lapse stage; DD-PR09, DD-PR11, REQ-PR12; Q-PR09 decided by the owner on #983,
// 2026-12-02; #1027). Pure: the switch, the stage dates, the stage of a day, the notice due on a day, the dispatch keys
// and the allow-lists of the two guards. Nothing here deletes anything: a club "due for deletion" is only listed.
import type { CalendarDate } from '@vereino/core'
import { addDays, daysBetween } from './pilot-dates'
import type { PilotStatus } from './status'

type Env = Readonly<Record<string, string | undefined>>

export const LAPSE_STAGES = ['grace', 'read_only', 'due_for_deletion'] as const

export type LapseStage = (typeof LAPSE_STAGES)[number]

/** Days of grace from the lapse start (banner and e-mail, nothing restricted). */
export const GRACE_DAYS = 14

/** Days of read-only access after the grace, in which the club administrator can still export the club. */
export const READ_ONLY_DAYS = 90

/** The notices of the lapse, one per step: grace start, read-only start, 30 and 7 days before the deletion date. */
export const LAPSE_NOTICES = ['grace', 'read_only', 'del30', 'del7'] as const

export type LapseNotice = (typeof LAPSE_NOTICES)[number]

export type LapseNoticeField =
  'lapseGraceNoticeSentAt' | 'lapseReadOnlyNoticeSentAt' | 'lapseDeletion30SentAt' | 'lapseDeletion7SentAt'

const NOTICE_FIELDS: Record<LapseNotice, LapseNoticeField> = {
  grace: 'lapseGraceNoticeSentAt',
  read_only: 'lapseReadOnlyNoticeSentAt',
  del30: 'lapseDeletion30SentAt',
  del7: 'lapseDeletion7SentAt',
}

export function isLapseStage(value: unknown): value is LapseStage {
  return typeof value === 'string' && (LAPSE_STAGES as readonly string[]).includes(value)
}

/** `VEREINO_PILOT_LAPSE_RULE=on` (any case, trimmed); unset or anything else is off, the default. */
export function isLapseRuleEnabled(env: Env): boolean {
  return (env.VEREINO_PILOT_LAPSE_RULE ?? '').trim().toLowerCase() === 'on'
}

export type LapseDates = {
  /** The first day of the read-only window (grace start + 14 days). */
  readOnlyFrom: CalendarDate
  /** The first day the club is due for deletion (read-only start + 90 days); nothing is deleted on it. */
  deletionDate: CalendarDate
}

export function lapseDates(lapseStartedOn: CalendarDate): LapseDates {
  const readOnlyFrom = addDays(lapseStartedOn, GRACE_DAYS)
  return { readOnlyFrom, deletionDate: addDays(readOnlyFrom, READ_ONLY_DAYS) }
}

/** The stage of a lapse started on `lapseStartedOn`, on the club's `today`. */
export function lapseStageOn(lapseStartedOn: CalendarDate, today: CalendarDate): LapseStage {
  const { readOnlyFrom, deletionDate } = lapseDates(lapseStartedOn)
  if (today < readOnlyFrom) return 'grace'
  if (today < deletionDate) return 'read_only'
  return 'due_for_deletion'
}

/** True when the stage restricts the club (read-only for its administrator, no access for its other users). */
export function lapseRestricts(stage: LapseStage | null): boolean {
  return stage === 'read_only' || stage === 'due_for_deletion'
}

export type LapseRow = {
  counted: boolean
  status: PilotStatus
  endDate: CalendarDate | null
  lapseStage: LapseStage | null
  lapseStartedOn: CalendarDate | null
  clubDeleted: boolean
}

export type LapseMove = { stage: LapseStage; startedOn: CalendarDate }

/**
 * Where the daily job moves the lapse of a row on the club's `today` (switch on), or null when nothing changes. Only a
 * counted `no_decision` row of a live club lapses. The grace starts on the first run with the switch on, never before
 * the day after the end: turning the switch on later never shortens a club's notice, it starts the 14 days then.
 */
export function lapseMove(row: LapseRow, today: CalendarDate): LapseMove | null {
  if (!row.counted || row.clubDeleted || row.status !== 'no_decision' || !row.endDate) return null
  if (!row.lapseStartedOn) {
    if (today <= row.endDate) return null
    return { stage: 'grace', startedOn: today }
  }
  const stage = lapseStageOn(row.lapseStartedOn, today)
  return stage === row.lapseStage ? null : { stage, startedOn: row.lapseStartedOn }
}

export type LapseNoticeState = {
  stage: LapseStage | null
  lapseStartedOn: CalendarDate | null
  sent: Record<LapseNoticeField, Date | null>
}

/**
 * The notice due on `today`, or null; each once per lapse (the timestamps are cleared with the stage). The stage's own
 * notice (grace start, read-only start) goes first; then, while read-only, the 7-day notice from 7 days before the
 * deletion date and the 30-day one from 30 days before while more than 7 remain (a late job sends only the notice that
 * still fits, as the end reminders do). A club due for deletion gets nothing more.
 */
export function dueLapseNotice(state: LapseNoticeState, today: CalendarDate): LapseNotice | null {
  if (!state.stage || !state.lapseStartedOn) return null
  if (state.stage === 'grace') return state.sent.lapseGraceNoticeSentAt ? null : 'grace'
  if (state.stage !== 'read_only') return null
  if (!state.sent.lapseReadOnlyNoticeSentAt) return 'read_only'
  const left = daysBetween(today, lapseDates(state.lapseStartedOn).deletionDate)
  if (left <= 7) return state.sent.lapseDeletion7SentAt ? null : 'del7'
  if (left <= 30) return state.sent.lapseDeletion30SentAt ? null : 'del30'
  return null
}

/** The row field that records a sent notice. */
export function lapseNoticeField(notice: LapseNotice): LapseNoticeField {
  return NOTICE_FIELDS[notice]
}

/** The empty notice record (no notice sent): a new lapse, or one cleared by a decision. */
export function noLapseNotices(): Record<LapseNoticeField, Date | null> {
  return {
    lapseGraceNoticeSentAt: null,
    lapseReadOnlyNoticeSentAt: null,
    lapseDeletion30SentAt: null,
    lapseDeletion7SentAt: null,
  }
}

/** The dispatch key `pilot-lapse:<club org>:<lapse start>:<notice>`, with `:operator` for the operator's copy. */
export function lapseNoticeKey(
  clubOrganizationId: string,
  lapseStartedOn: CalendarDate,
  notice: LapseNotice,
  recipient: 'club' | 'operator',
): string {
  const key = `pilot-lapse:${clubOrganizationId}:${lapseStartedOn}:${notice}`
  return recipient === 'operator' ? `${key}:operator` : key
}

/**
 * True when a decision clears the lapse: any status other than `no_decision` (paid, a status correction to deciding
 * or pilot, an extension, an end) leaves no lapse behind.
 */
export function lapseClearedBy(status: PilotStatus): boolean {
  return status !== 'no_decision'
}

// ---------------------------------------------------------------------------------------------------------------------
// The guards (REQ-PR12; owner decision of 2026-12-02 on #1027: option A)

/** The message page a user without `club_admin` of a restricted club is sent to (member app, phone first). */
export const LAPSED_PAGE_PATH = '/club/lapsed'

/**
 * Commands a restricted club may still run: the register's own (the job, the operator), the club administrator's
 * export request and the actor's own profile update (a password or language change of one's own account).
 */
export function commandAllowedWhileReadOnly(
  commandId: string,
  input: { id?: unknown } | null | undefined,
  actorId: string | null,
): boolean {
  if (commandId.startsWith('pilot_register.')) return true
  if (commandId === 'club_core.clubs.export_request') return true
  return commandId === 'auth.users.update' && actorId !== null && input?.id === actorId
}

/**
 * API paths (without `/api`) a user without `club_admin` of a restricted club may still call: sign-in, session and
 * sign-out (`/auth/…`) and the own profile (`/foundation/profile/…`).
 */
export function apiPathAllowedWhileLapsed(pathname: string): boolean {
  return pathname.startsWith('/auth/') || pathname === '/auth' || pathname.startsWith('/foundation/profile')
}

/** Pages such a user may still open: the message page itself. */
export function pagePathAllowedWhileLapsed(pathname: string): boolean {
  return pathname === LAPSED_PAGE_PATH
}

/**
 * The operator's deletion commands of a club due for deletion (DD-PR11): the dry run first, then the real run; the slug
 * is typed twice (`--confirm`). Null for a club without a public slug (the operator finds it in `club_core`).
 */
export function deleteClubCommands(slug: string | null): { dryRun: string; delete: string } | null {
  if (!slug) return null
  const base = `yarn mercato club_core delete-club --slug ${slug} --confirm ${slug}`
  return { dryRun: `${base} --dry-run`, delete: base }
}
