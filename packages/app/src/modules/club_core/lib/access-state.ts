// The club access state (club access state spec, `.ai/specs/implemented/2026-12-13-vereino-club-access-state.md`: REQ-AS01,
// REQ-AS02, DD-AS02, DD-AS03, DD-AS05; #1529). What a club sees and is restricted by because of a writer's record (today
// the operator's pilot register): the access status, the term end, the first paid month, the price guarantee, the
// contact address and the restriction stage with its dates. The writer computes every date; this file derives only
// what is generic — the days left, the banner, which stored stage is shown — and decides how a new state replaces the
// stored one (which sent-notice timestamps it clears). Pure; names no writer.
import { calendarDateInZone, type CalendarDate } from '@vereino/core'

type Env = Readonly<Record<string, string | undefined>>

export const ACCESS_STATUSES = ['awaiting_start', 'trial', 'deciding', 'paid', 'ended', 'no_decision'] as const

export type AccessStatus = (typeof ACCESS_STATUSES)[number]

export const RESTRICTION_STAGES = ['grace', 'read_only', 'due_for_deletion'] as const

export type RestrictionStage = (typeof RESTRICTION_STAGES)[number]

/**
 * Why a club is restricted (#1953): its free pilot ended without a decision, or a payment is overdue. The cause
 * chooses only the texts (banner, notices); the enforcement, the switch and the dates are the same for both.
 */
export const RESTRICTION_CAUSES = ['pilot_ended', 'payment_overdue'] as const

export type RestrictionCause = (typeof RESTRICTION_CAUSES)[number]

/** A restriction (or stored row) without a cause is a pilot that ended (the only cause before #1953). */
export const DEFAULT_RESTRICTION_CAUSE: RestrictionCause = 'pilot_ended'

/** The panel banner: the term ends soon (`deciding`), or ended without a decision (`no_decision`). */
export type AccessBanner = 'ending' | 'ended' | null

export type AccessRestriction = {
  stage: RestrictionStage
  /** Absent = `pilot_ended` (`restrictionCauseOf`). */
  cause?: RestrictionCause
  startedOn: CalendarDate
  readOnlyFrom: CalendarDate
  deletionDate: CalendarDate
}

/** What a writer sets (`club_core.access_state.set` → `state`). */
export type AccessStateInput = {
  status: AccessStatus
  termEndsOn: CalendarDate | null
  firstPaidMonth: CalendarDate | null
  priceGuaranteedUntil: CalendarDate | null
  contactEmail: string | null
  restriction: AccessRestriction | null
}

/** The sent-at timestamps of the club notices (`lib/access-notices.ts`). */
export type AccessNoticeStamps = {
  ending30SentAt: Date | null
  ending7SentAt: Date | null
  graceNoticeSentAt: Date | null
  readOnlyNoticeSentAt: Date | null
  deletion30SentAt: Date | null
  deletion7SentAt: Date | null
}

/** A stored state: the writer's input plus the notice timestamps. */
export type StoredAccessState = AccessStateInput & AccessNoticeStamps

/** What the club administrator reads (`GET /api/club_core/access-state`). */
export type ClubAccessStateView = {
  status: AccessStatus
  termEndsOn: CalendarDate | null
  daysLeft: number | null
  firstPaidMonth: CalendarDate | null
  priceGuaranteedUntil: CalendarDate | null
  contactEmail: string | null
  banner: AccessBanner
  /** Shown only while the restriction switch is on (DD-AS05); the banner then shows the stage instead. */
  restrictionStage: RestrictionStage | null
  /** The restriction's cause, with the stage (null without one). */
  restrictionCause: RestrictionCause | null
  readOnlyFrom: CalendarDate | null
  deletionDate: CalendarDate | null
}

function isTrue(value: string | undefined): boolean {
  return ['1', 'true', 'yes', 'on'].includes((value ?? '').trim().toLowerCase())
}

/** `VEREINO_PILOT_LAPSE_RULE=on` (any case, trimmed): the restriction switch; unset or anything else is off. */
export function restrictionSwitchOn(env: Env): boolean {
  return (env.VEREINO_PILOT_LAPSE_RULE ?? '').trim().toLowerCase() === 'on'
}

/**
 * Whether this instance may act on a stored state (send the club notices, enforce a restriction): production
 * (`VEREINO_ENVIRONMENT=production`) or the integration runner's allow flag
 * (`VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION`). A staging copy of the production database acts on nothing.
 */
export function instanceMayAct(env: Env): boolean {
  return (
    (env.VEREINO_ENVIRONMENT ?? '').trim() === 'production' || isTrue(env.VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION)
  )
}

/** Restrictions act only while the switch is on and the instance may act (DD-AS05). */
export function restrictionsActive(env: Env): boolean {
  return restrictionSwitchOn(env) && instanceMayAct(env)
}

/** The cause of a restriction; absent reads as `pilot_ended`. */
export function restrictionCauseOf(restriction: AccessRestriction): RestrictionCause {
  return restriction.cause ?? DEFAULT_RESTRICTION_CAUSE
}

/**
 * The cause a stored row names (#2019): a known cause as is; null, absent or an unknown value reads as `pilot_ended`, so
 * a row the guards cannot interpret still restricts and keeps the old texts.
 */
export function storedRestrictionCause(value: unknown): RestrictionCause {
  return (RESTRICTION_CAUSES as readonly unknown[]).includes(value)
    ? (value as RestrictionCause)
    : DEFAULT_RESTRICTION_CAUSE
}

/** True for a stage that restricts the club (read-only for its administrator, no access for its other users). */
export function stageRestricts(stage: RestrictionStage | null): boolean {
  return stage === 'read_only' || stage === 'due_for_deletion'
}

export function accessBannerOf(status: AccessStatus): AccessBanner {
  if (status === 'deciding') return 'ending'
  if (status === 'no_decision') return 'ended'
  return null
}

/** The club's "today" in its time zone; an unknown zone falls back to `Europe/Warsaw`. */
export function clubTodayIn(now: Date, timeZone: string): CalendarDate {
  try {
    return calendarDateInZone(now, timeZone)
  } catch {
    return calendarDateInZone(now, 'Europe/Warsaw')
  }
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysFromTo(from: CalendarDate, to: CalendarDate): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/** The read model of a stored state on the club's `today`; the stage only while the switch is on. */
export function accessStateView(state: AccessStateInput, today: CalendarDate, switchOn: boolean): ClubAccessStateView {
  const restriction = switchOn ? state.restriction : null
  return {
    status: state.status,
    termEndsOn: state.termEndsOn,
    daysLeft: state.termEndsOn ? daysFromTo(today, state.termEndsOn) : null,
    firstPaidMonth: state.firstPaidMonth,
    priceGuaranteedUntil: state.priceGuaranteedUntil,
    contactEmail: state.contactEmail,
    banner: accessBannerOf(state.status),
    restrictionStage: restriction?.stage ?? null,
    restrictionCause: restriction ? restrictionCauseOf(restriction) : null,
    readOnlyFrom: restriction?.readOnlyFrom ?? null,
    deletionDate: restriction?.deletionDate ?? null,
  }
}

const NO_ENDING_STAMPS = { ending30SentAt: null, ending7SentAt: null } as const

const NO_RESTRICTION_STAMPS = {
  graceNoticeSentAt: null,
  readOnlyNoticeSentAt: null,
  deletion30SentAt: null,
  deletion7SentAt: null,
} as const

/**
 * A new restriction: none before, one that starts later than the stored one (an earlier start is the same
 * restriction, e.g. a corrected start), or one with another cause. Its notices start unsent.
 */
function newRestriction(before: AccessRestriction | null, after: AccessRestriction): boolean {
  return !before || after.startedOn > before.startedOn || restrictionCauseOf(after) !== restrictionCauseOf(before)
}

function sameRestriction(a: AccessRestriction | null, b: AccessRestriction | null): boolean {
  if (!a || !b) return a === b
  return (
    a.stage === b.stage &&
    restrictionCauseOf(a) === restrictionCauseOf(b) &&
    a.startedOn === b.startedOn &&
    a.readOnlyFrom === b.readOnlyFrom &&
    a.deletionDate === b.deletionDate
  )
}

function sameInput(a: AccessStateInput, b: AccessStateInput): boolean {
  return (
    a.status === b.status &&
    a.termEndsOn === b.termEndsOn &&
    a.firstPaidMonth === b.firstPaidMonth &&
    a.priceGuaranteedUntil === b.priceGuaranteedUntil &&
    a.contactEmail === b.contactEmail &&
    sameRestriction(a.restriction, b.restriction)
  )
}

export type AccessStatePlan = { next: StoredAccessState | null; changed: boolean }

/**
 * How `input` replaces the stored state (null = none). A changed term end clears the end-notice timestamps (one
 * reminder per end date); a cleared or new restriction clears the restriction-notice timestamps (one notice per
 * restriction). `changed` is false for equal input.
 */
export function nextAccessState(current: StoredAccessState | null, input: AccessStateInput | null): AccessStatePlan {
  if (!input) return { next: null, changed: current !== null }
  if (!current) return { next: { ...input, ...NO_ENDING_STAMPS, ...NO_RESTRICTION_STAMPS }, changed: true }
  const ending = current.termEndsOn === input.termEndsOn ? {} : NO_ENDING_STAMPS
  const restriction =
    !input.restriction || newRestriction(current.restriction, input.restriction) ? NO_RESTRICTION_STAMPS : {}
  return {
    next: { ...current, ...input, ...ending, ...restriction },
    changed: !sameInput(current, input),
  }
}
