// The club notices of the access state (club access state spec REQ-AS03, DD-AS04, DD-AS10; #1529): which notice to the
// club administrators is due on the club's "today", the row field that records it and the dispatch idempotency key.
// The rules and keys are the pilot register's (REQ-PR08, REQ-PR12, DD-PR07) unchanged, so a notice enqueued before the
// switch-over is never sent twice:
// - an end reminder at `end − 30` days (while more than 7 remain) and `end − 7` days, while the status is `trial` or
//   `deciding`, once per end date; a late run sends only the reminder that still fits; only while the instance may act;
// - a restriction notice at the grace start, the read-only start, and 30 and 7 days before the deletion date, once per
//   restriction; only while restrictions are active (switch on, instance may act). A pilot that ended needs the term
//   end (its notice names it); an overdue payment does not (#1953) and has its own dispatch key.
// Pure.
import type { CalendarDate } from '@vereino/core'
import {
  daysFromTo,
  restrictionCauseOf,
  type AccessNoticeStamps,
  type RestrictionCause,
  type StoredAccessState,
} from './access-state'

export const ENDING_NOTICES = ['ending_30', 'ending_7'] as const

export type EndingNotice = (typeof ENDING_NOTICES)[number]

export const RESTRICTION_NOTICES = ['grace', 'read_only', 'del30', 'del7'] as const

export type RestrictionNotice = (typeof RESTRICTION_NOTICES)[number]

export type AccessNoticeKind = EndingNotice | RestrictionNotice

const STAMP_FIELDS: Record<AccessNoticeKind, keyof AccessNoticeStamps> = {
  ending_30: 'ending30SentAt',
  ending_7: 'ending7SentAt',
  grace: 'graceNoticeSentAt',
  read_only: 'readOnlyNoticeSentAt',
  del30: 'deletion30SentAt',
  del7: 'deletion7SentAt',
}

export function isEndingNotice(kind: AccessNoticeKind): kind is EndingNotice {
  return kind === 'ending_30' || kind === 'ending_7'
}

/** The days before the end of an end reminder (`30` or `7`). */
export function endingDays(kind: EndingNotice): 30 | 7 {
  return kind === 'ending_30' ? 30 : 7
}

/** The state field that records a sent notice. */
export function noticeStampField(kind: AccessNoticeKind): keyof AccessNoticeStamps {
  return STAMP_FIELDS[kind]
}

/** The end reminder due on `today`, or null. */
export function dueEndingNotice(state: StoredAccessState, today: CalendarDate): EndingNotice | null {
  if (state.status !== 'trial' && state.status !== 'deciding') return null
  if (!state.termEndsOn) return null
  const left = daysFromTo(today, state.termEndsOn)
  if (left < 0) return null
  if (left <= 7) return state.ending7SentAt ? null : 'ending_7'
  if (left <= 30) return state.ending30SentAt ? null : 'ending_30'
  return null
}

/**
 * The restriction notice due on `today`, or null: the stage's own notice first (grace start, read-only start); then,
 * while read-only, the 7-day notice from 7 days before the deletion date and the 30-day one from 30 days before while
 * more than 7 remain. A club due for deletion gets nothing more. A pilot that ended needs the term end (the notice
 * names it); an overdue payment does not.
 */
export function dueRestrictionNotice(state: StoredAccessState, today: CalendarDate): RestrictionNotice | null {
  const restriction = state.restriction
  if (!restriction) return null
  if (restrictionCauseOf(restriction) === 'pilot_ended' && !state.termEndsOn) return null
  if (restriction.stage === 'grace') return state.graceNoticeSentAt ? null : 'grace'
  if (restriction.stage !== 'read_only') return null
  if (!state.readOnlyNoticeSentAt) return 'read_only'
  const left = daysFromTo(today, restriction.deletionDate)
  if (left <= 7) return state.deletion7SentAt ? null : 'del7'
  if (left <= 30) return state.deletion30SentAt ? null : 'del30'
  return null
}

export type NoticeGates = { mayAct: boolean; restrictionsActive: boolean }

/** Every notice due on `today` under the gates (at most one end reminder and one restriction notice). */
export function dueAccessNotices(
  state: StoredAccessState,
  today: CalendarDate,
  gates: NoticeGates,
): AccessNoticeKind[] {
  const due: AccessNoticeKind[] = []
  const ending = gates.mayAct ? dueEndingNotice(state, today) : null
  if (ending) due.push(ending)
  const restriction = gates.restrictionsActive ? dueRestrictionNotice(state, today) : null
  if (restriction) due.push(restriction)
  return due
}

/** The end reminder's dispatch key `pilot:<club org>:<end>:<days>` (unchanged from the pilot register). */
export function endingNoticeKey(clubOrganizationId: string, termEndsOn: CalendarDate, kind: EndingNotice): string {
  return `pilot:${clubOrganizationId}:${termEndsOn}:${String(endingDays(kind))}`
}

const RESTRICTION_KEY_PREFIXES: Record<RestrictionCause, string> = {
  pilot_ended: 'pilot-lapse',
  payment_overdue: 'payment-overdue',
}

/**
 * The restriction notice's dispatch key `<prefix>:<club org>:<start>:<notice>`: `pilot-lapse` for a pilot that ended
 * (unchanged from the pilot register), `payment-overdue` for an overdue payment (#1953).
 */
export function restrictionNoticeKey(
  clubOrganizationId: string,
  startedOn: CalendarDate,
  kind: RestrictionNotice,
  cause: RestrictionCause = 'pilot_ended',
): string {
  return `${RESTRICTION_KEY_PREFIXES[cause]}:${clubOrganizationId}:${startedOn}:${kind}`
}
