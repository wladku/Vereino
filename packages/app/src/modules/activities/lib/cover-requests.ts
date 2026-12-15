// Coach-to-coach cover requests (coach substitutions spec, phase 1: REQ-CS01…CS04, BR-CS1…BR-CS5, DD-CS01…DD-CS06;
// #1581): the statuses of a request and the moves between them, who may open one, when a candidate may accept, the
// deadline two hours before the start when the job settles a request, the coordinators' notice 24 hours before, who may
// read a request and the free candidates it is offered to. Pure: callers pass "now".
import { UNSTAFFED_WARNING_HOURS } from './substitutions'

export const COVER_REQUEST_STATUSES = [
  'open',
  'accepted',
  'confirmed',
  'withdrawn',
  'declined',
  'expired',
  'superseded',
] as const

export type CoverRequestStatus = (typeof COVER_REQUEST_STATUSES)[number]

/** A request that still holds the session (BR-CS3): at most one per session (partial unique index, DD-CS03). */
export const ACTIVE_COVER_STATUSES: readonly CoverRequestStatus[] = ['open', 'accepted']

/** The club setting `cover_confirmation` (DD-CS04): a confirmer confirms, or an acceptance is the confirmation. */
export const COVER_CONFIRMATION_RULES = ['coordinator', 'automatic'] as const

export type CoverConfirmationRule = (typeof COVER_CONFIRMATION_RULES)[number]

/** A stored setting read leniently: anything but `automatic` keeps the coordinator's confirmation (the default). */
export function coverConfirmationRule(value: unknown): CoverConfirmationRule {
  return value === 'automatic' ? 'automatic' : 'coordinator'
}

/** Whether a request still holds the session. */
export function isActiveCoverStatus(status: string): boolean {
  return (ACTIVE_COVER_STATUSES as readonly string[]).includes(status)
}

/** The coordinators are told about a request still open this many hours before the start (BR-CS5). */
export const COVER_STILL_OPEN_HOURS = 24

const HOUR_MS = 3_600_000

/** The deadline of a request (BR-CS4): two hours before the session starts, when the job settles it. */
export function coverDeadline(startAt: Date): Date {
  return new Date(startAt.getTime() - UNSTAFFED_WARNING_HOURS * HOUR_MS)
}

/** Whether the deadline has come. */
export function pastCoverDeadline(startAt: Date, now: Date): boolean {
  return now.getTime() >= coverDeadline(startAt).getTime()
}

export type CoverOpenProblem = 'not_coach' | 'not_planned' | 'started' | 'past_deadline'

/**
 * Why the caller may not ask for cover (BR-CS1; 422 `cover_not_allowed` with this `problem`), or null: only the
 * session's current coach, only for a planned session, and only until the deadline two hours before the start (#1592):
 * a request opened later could not be accepted and would expire into a reported absence at the next job run.
 */
export function coverOpenProblem(
  occurrence: { status: string; startAt: Date; coachPersonId?: string | null },
  callerPersonId: string | null,
  now: Date,
): CoverOpenProblem | null {
  if (!callerPersonId || occurrence.coachPersonId !== callerPersonId) return 'not_coach'
  if (occurrence.status !== 'planned') return 'not_planned'
  if (occurrence.startAt.getTime() <= now.getTime()) return 'started'
  return pastCoverDeadline(occurrence.startAt, now) ? 'past_deadline' : null
}

/**
 * "Ask for cover" shows for the session's coach while asking is possible and no request holds the session. The route
 * keeps the rule; this only mirrors it.
 */
export function canAskForCover(
  occurrence: { status: string; coachPersonId: string | null; startAt: string },
  selfPersonId: string | null,
  hasActiveRequest: boolean,
  now: Date,
): boolean {
  if (hasActiveRequest) return false
  const startAt = new Date(occurrence.startAt)
  if (Number.isNaN(startAt.getTime())) return false
  return coverOpenProblem({ ...occurrence, startAt }, selfPersonId, now) === null
}

export type CoverAcceptProblem = 'taken' | 'withdrawn' | 'expired' | 'superseded' | 'past_deadline'

/** The request ended without a colleague taking it: each reason answers its own 409 (#1605). */
const ENDED_WITHOUT_TAKER: ReadonlyMap<string, CoverAcceptProblem> = new Map([
  ['withdrawn', 'withdrawn'],
  ['expired', 'expired'],
  ['superseded', 'superseded'],
])

/**
 * Why an acceptance is refused (BR-CS2), or null: someone else was faster (accepted, confirmed or declined: 409
 * `cover_request_taken`), the requester withdrew it (409 `cover_request_withdrawn`), it expired at the deadline (409
 * `cover_request_expired`), the session was cancelled, moved or got another coach (409 `cover_request_superseded`), or
 * the deadline passed on an open request (409 `cover_request_changed`). The candidate and busy checks are the service's.
 */
export function coverAcceptProblem(request: { status: string }, startAt: Date, now: Date): CoverAcceptProblem | null {
  if (request.status !== 'open') return ENDED_WITHOUT_TAKER.get(request.status) ?? 'taken'
  return pastCoverDeadline(startAt, now) ? 'past_deadline' : null
}

/** The 409 error code of a refused acceptance (#1605). */
export const COVER_ACCEPT_ERROR_CODES = {
  taken: 'cover_request_taken',
  withdrawn: 'cover_request_withdrawn',
  expired: 'cover_request_expired',
  superseded: 'cover_request_superseded',
  past_deadline: 'cover_request_changed',
} as const satisfies Record<CoverAcceptProblem, string>

export type CoverDecision = 'confirm' | 'decline' | 'withdraw'

/** The statuses each decision starts from: a confirmer decides an accepted request; the requester withdraws it. */
const DECISION_FROM: Readonly<Record<CoverDecision, readonly CoverRequestStatus[]>> = {
  confirm: ['accepted'],
  decline: ['accepted'],
  withdraw: ['open', 'accepted'],
}

/** Whether a request in `status` may take `decision` (409 `cover_request_changed` otherwise). */
export function coverDecisionAllowed(status: string, decision: CoverDecision): boolean {
  return (DECISION_FROM[decision] as readonly string[]).includes(status)
}

/**
 * What the job does at the deadline (BR-CS4): an accepted request is confirmed, an open one expires into a reported
 * absence; nothing before the deadline or for a request that already ended.
 */
export function coverSettlement(request: { status: string }, startAt: Date, now: Date): 'confirm' | 'expire' | null {
  if (!isActiveCoverStatus(request.status) || !pastCoverDeadline(startAt, now)) return null
  return request.status === 'accepted' ? 'confirm' : 'expire'
}

/** The coordinators' notice about a request still open (BR-CS5): once, from 24 hours before the start until the deadline. */
export function coverStillOpenDue(
  request: { status: string; coordinatorNotifiedAt?: Date | null },
  startAt: Date,
  now: Date,
): boolean {
  if (request.status !== 'open' || request.coordinatorNotifiedAt) return false
  if (pastCoverDeadline(startAt, now)) return false
  return now.getTime() >= startAt.getTime() - COVER_STILL_OPEN_HOURS * HOUR_MS
}

/** The starts a settle run looks at: every session whose deadline or still-open notice is due by `now`. */
export function coverJobHorizon(now: Date): Date {
  return new Date(now.getTime() + COVER_STILL_OPEN_HOURS * HOUR_MS)
}

/**
 * The candidates a request is offered to (DD-CS06): the club's coach candidates on the session date without the
 * requester and without the coaches busy at that time, each once, sorted.
 */
export function freeCoverCandidates(
  candidateIds: readonly string[],
  busyPersonIds: readonly string[],
  requesterPersonId: string,
): string[] {
  const busy = new Set(busyPersonIds)
  return [...new Set(candidateIds)].filter((id) => id !== requesterPersonId && !busy.has(id)).sort()
}

export type CoverViewer = {
  personId: string | null
  /** A coach candidate on the session date who is free then (recomputed by the service). */
  isCandidate: boolean
  /** A coordinator of the session's section or a club administrator. */
  isConfirmer: boolean
}

/**
 * How the caller reads a request, or null (404), in this order: the requester, the acceptor, a candidate while it is
 * open (a coordinator who coaches takes an offer like any colleague), a confirmer.
 */
export function coverViewerRole(
  request: { status: string; requestedByPersonId: string; acceptedByPersonId?: string | null },
  viewer: CoverViewer,
): 'requester' | 'acceptor' | 'confirmer' | 'candidate' | null {
  if (viewer.personId && request.requestedByPersonId === viewer.personId) return 'requester'
  if (viewer.personId && request.acceptedByPersonId === viewer.personId) return 'acceptor'
  if (request.status === 'open' && viewer.isCandidate) return 'candidate'
  if (viewer.isConfirmer) return 'confirmer'
  return null
}
