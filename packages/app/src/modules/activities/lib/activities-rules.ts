// Pure rules of `activities` (club spec glossary *Activity*, *Session*, *Session conflict*, *One-off event*, *Session
// cancellation*; DD-10; foundation II DD-G02…DD-G05): the activity types and which group kinds take them, the session
// status table, the generation horizon, the conflict check over a place tree and a coach, the wall time of an instant
// and the people a cancelled session concerns. Time is a parameter (S3.5); nothing here reads the database.
import {
  addCalendarDays,
  disciplineTemplate,
  calendarDateInZone,
  countsAsMinorOn,
  defineTransitions,
  findOverlaps,
  occurrenceDates,
  type CalendarDate,
  type DateWindow,
  type Interval,
  type ActingRole,
  type Recurrence,
  type RecurrenceParseOptions,
} from '@vereino/core'

/**
 * How `activities` reads a series rule: weekly, or daily with an end and at most 31 sessions (any-discipline spec
 * DD-AD10, REQ-AD10). Every parse of an activity rule passes it; facility rentals do not and stay weekly-only.
 */
export const ACTIVITY_RECURRENCE = { frequencies: ['WEEKLY', 'DAILY'] } as const satisfies RecurrenceParseOptions

/**
 * `training` (UI: "class" for a class group), `match`, `sparring`, `tournament`, `competition` (any-discipline spec
 * REQ-AD07, #1503: zawody without an opponent or a team score, any group kind), `camp`, `other`.
 */
export const ACTIVITY_TYPES = ['training', 'match', 'sparring', 'tournament', 'competition', 'camp', 'other'] as const
export type ActivityType = (typeof ACTIVITY_TYPES)[number]

/** Whether `value` is one of `ACTIVITY_TYPES`. */
export function isActivityType(value: unknown): value is ActivityType {
  return typeof value === 'string' && (ACTIVITY_TYPES as readonly string[]).includes(value)
}

/** Types only a `team` group takes (club spec DD-03a). */
export const TEAM_ONLY_TYPES: readonly ActivityType[] = ['match', 'sparring']

/**
 * Types a coach may create as a one-off event for their own group without the coordinator (REQ-027): a `sparring` or a
 * `match` only for a team (REQ-A08, DD-A04); `training` and `camp` stay the coordinator's series.
 */
export const EVENT_TYPES: readonly ActivityType[] = ['sparring', 'match', 'tournament', 'competition', 'other']

export type GroupKindLike = 'team' | 'class_group'

/** False for `match` and `sparring` on a class group; every other pair is allowed. */
export function typeAllowedForGroup(type: ActivityType, kind: GroupKindLike): boolean {
  return kind === 'team' || !TEAM_ONLY_TYPES.includes(type)
}

/** The types the activity wizard offers for a group of `kind` (README B-14): no `match` or `sparring` for a class group. */
export function typesForGroupKind(kind: GroupKindLike): ActivityType[] {
  return ACTIVITY_TYPES.filter((type) => typeAllowedForGroup(type, kind))
}

/** The event types the coach's form offers for a group of `kind` (REQ-A08): no `match` or `sparring` for a class group. */
export function eventTypesForGroupKind(kind: GroupKindLike): ActivityType[] {
  return EVENT_TYPES.filter((type) => typeAllowedForGroup(type, kind))
}

/**
 * The types a form offers for a group of `kind` in a section of `discipline` (any-discipline spec DD-AD06, REQ-AD07):
 * those of `candidates` the discipline's template lists, in the order of `candidates`, that the kind takes. Football's
 * template lists today's six types, so a football section is offered exactly what it was; an unknown or missing
 * discipline reads as football. The server still accepts every type (offered, not enforced).
 */
export function offeredTypes(
  candidates: readonly ActivityType[],
  kind: GroupKindLike | null,
  discipline: string | null | undefined,
): ActivityType[] {
  return offeredTypesOfDisciplines(candidates, kind, [discipline])
}

/**
 * The types offered where several disciplines apply (a club event part without a group, of a whole-club event): those
 * of `candidates` that any of the disciplines' templates lists and the kind takes. No discipline reads as football.
 */
export function offeredTypesOfDisciplines(
  candidates: readonly ActivityType[],
  kind: GroupKindLike | null,
  disciplines: readonly (string | null | undefined)[],
): ActivityType[] {
  const listed = new Set(
    (disciplines.length > 0 ? disciplines : [null]).flatMap((id) => disciplineTemplate(id).eventTypes),
  )
  return candidates.filter((type) => listed.has(type) && (kind === null || typeAllowedForGroup(type, kind)))
}

/**
 * The type an event form falls back to among the `offered` ones: a tournament as before where it is offered, else the
 * first offered type (a swimming group: `competition`), else `other`.
 */
export function fallbackEventType(offered: readonly ActivityType[]): ActivityType {
  return offered.includes('tournament') ? 'tournament' : (offered[0] ?? 'other')
}

/** A `match` or `sparring` is played against an opponent (an external team, club spec *Activity*). */
export function takesOpponent(type: string | null | undefined): boolean {
  return TEAM_ONLY_TYPES.some((teamType) => teamType === type)
}

/**
 * Whether a write may name an opponent for the type: every type as before except `competition` (any-discipline spec
 * REQ-AD07), which has no opponent and no team score. The forms show the opponent field only where `takesOpponent`.
 */
export function acceptsOpponent(type: string): boolean {
  return type !== 'competition'
}

/** The i18n key of a type's label: a class group's `training` reads "Classes" (club spec glossary *Activity*). */
export function typeLabelKey(type: ActivityType, kind?: GroupKindLike | null): string {
  return type === 'training' && kind === 'class_group' ? 'activities.types.classes' : `activities.types.${type}`
}

export const OCCURRENCE_STATUSES = ['planned', 'done', 'cancelled'] as const
export type OccurrenceStatus = (typeof OCCURRENCE_STATUSES)[number]

/**
 * The session transition table (foundation II *Data Models*): `planned → done | cancelled`; the administrator puts a
 * `cancelled` session back with a reason (`activities.occurrences.restore`, #268) and reopens a `done` one with a reason
 * (`activities.occurrences.reopen`, #588). No state is terminal.
 */
export const sessionTransitions = defineTransitions({
  states: OCCURRENCE_STATUSES,
  entry: ['planned'],
  transitions: [
    ['planned', 'done'],
    ['planned', 'cancelled'],
    ['cancelled', 'planned'],
    ['done', 'planned'],
  ],
  terminal: [],
})

/**
 * A stored session a series edit leaves where it is (DD-G03): the club acted on it — cancelled, done, or with
 * checked-off attendance or a substitution (#33, E06-S13 #95; club spec *Data Models*: re-planning touches sessions
 * "without attendance").
 */
export function isPinnedSession(status: OccurrenceStatus, actedOn: boolean): boolean {
  return status !== 'planned' || actedOn
}

/** The generation horizon in weeks (club spec DD-10; foundation II keeps the constant, no club setting). */
export const HORIZON_WEEKS = 16

/** The largest declaration deadline the forms take, in hours before the start: 14 days (REQ-A07). */
export const MAX_CONFIRM_BY_HOURS = 336

/** The last day of the horizon that starts on `today`. */
export function horizonEnd(today: CalendarDate): CalendarDate {
  return addCalendarDays(today, HORIZON_WEEKS * 7)
}

/**
 * The days a series generates sessions for: from `today` (never the past) or the series' first day, to the horizon
 * end or the series' last day, whichever comes first; null when the window is empty.
 */
export function generationWindow(
  today: CalendarDate,
  startsOn: CalendarDate,
  endsOn: CalendarDate | null,
): DateWindow | null {
  const from = startsOn > today ? startsOn : today
  const end = horizonEnd(today)
  const to = endsOn !== null && endsOn < end ? endsOn : end
  return to < from ? null : { from, to }
}

/** How far ahead a rule without an end is checked for at least one session (one year). */
const OPEN_RULE_PROBE_DAYS = 366

/** True when the rule produces at least one session between its first day and its end (club spec: 0 sessions → 422). */
export function ruleYieldsSessions(rule: Recurrence, startsOn: CalendarDate, endsOn: CalendarDate | null): boolean {
  const to = endsOn ?? addCalendarDays(startsOn, OPEN_RULE_PROBE_DAYS)
  return occurrenceDates(rule, startsOn, { from: startsOn, to }).length > 0
}

/**
 * The last day a series may still have a session — the rule's `UNTIL`, the series' `ends_on`, whichever is earlier;
 * the day itself for a one-off activity — or null when the series is open-ended (a `COUNT` rule is bounded by its
 * dates only when it also has an end).
 */
export function lastSessionDay(
  rule: Recurrence | null,
  startsOn: CalendarDate,
  endsOn: CalendarDate | null,
): CalendarDate | null {
  if (rule === null) return startsOn
  const bounds = [rule.until, endsOn].filter((day): day is CalendarDate => day !== null).sort()
  return bounds[0] ?? null
}

/**
 * The dates a series rule still has in `window` past what the generator stored (course fees spec DD-CF04, #1489):
 * from the later of the window start, the series start and `generatedFrom` (the day after `generated_until`; null when
 * nothing was generated yet) to the earlier of the window end and the series' last day.
 */
export function seriesDatesAfterGenerated(
  rule: Recurrence,
  series: { startsOn: CalendarDate; endsOn: CalendarDate | null; generatedFrom: CalendarDate | null },
  window: DateWindow,
): CalendarDate[] {
  const from = [window.from, series.startsOn, ...(series.generatedFrom ? [series.generatedFrom] : [])].sort().at(-1)
  const last = lastSessionDay(rule, series.startsOn, series.endsOn)
  const to = last !== null && last < window.to ? last : window.to
  if ((from as CalendarDate) > to) return []
  return occurrenceDates(rule, series.startsOn, { from: from as CalendarDate, to })
}

/** The wall time `HH:mm:ss` an instant shows in a time zone. */
export function wallTimeInZone(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant)
  const byType = Object.fromEntries(parts.map((entry) => [entry.type, entry.value])) as Record<string, string>
  return `${byType.hour}:${byType.minute}:${byType.second}`
}

/** The club-zone date and wall time of an instant (a one-off event's first day and times). */
export function localDateTime(instant: Date, timeZone: string): { date: CalendarDate; time: string } {
  return { date: calendarDateInZone(instant, timeZone), time: wallTimeInZone(instant, timeZone) }
}

// --- Conflicts (club spec glossary *Session conflict*; foundation II DD-G05) ---

/** A session about to be written: its key (the slot date or the session id) and its instants. */
export type CandidateSession = {
  readonly key: string
  readonly startAt: Date
  readonly endAt: Date
  /**
   * A stored session a series edit keeps on its place and times (#122): blocks of the occupancy provider (a closure,
   * a rental) entered over it already flagged it `needs_reschedule`, so they do not refuse the edit; sessions and the
   * coach still do.
   */
  readonly keepsSlot?: boolean
}

/** A stored `planned` session that may block a candidate. */
export type BlockingSession = {
  readonly id: string
  /** Null at a typed venue (REQ-A08): such a session blocks only its coach. */
  readonly placeId: string | null
  readonly coachPersonId: string | null
  readonly startAt: Date
  readonly endAt: Date
}

/** An interval from the optional occupancy provider (a booking, closure or maintenance; phase 5). */
export type ExternalBlock = { readonly id: string; readonly placeId: string; readonly start: Date; readonly end: Date }

export type ConflictInput = {
  readonly candidates: readonly CandidateSession[]
  /**
   * The place every candidate uses, its capacity (`capacity_groups`) and its ancestors and descendants; null at a typed
   * venue (REQ-A08), which occupies no club place, so only the coach is checked.
   */
  readonly placeId: string | null
  readonly capacity: number
  readonly relatedPlaceIds: readonly string[]
  /** The coach every candidate uses, if any: a coach leads one session at a time. */
  readonly coachPersonId: string | null
  readonly existing: readonly BlockingSession[]
  readonly external?: readonly ExternalBlock[]
}

export type ConflictKind = 'place' | 'coach'

export type SessionConflict = {
  readonly key: string
  readonly kind: ConflictKind
  /** Ids of the stored sessions or external blocks the candidate collides with. */
  readonly conflictingIds: readonly string[]
}

const PLACE_RESOURCE = 'place'
const COACH_RESOURCE = 'coach'

/**
 * The conflicts of the candidates (club spec: on the same place, its ancestors or descendants, the overlapping
 * `planned` sessions must not exceed the place's `capacity_groups`; foundation II: a coach is booked once at a time).
 * Sessions on the candidate place's family are re-keyed to the candidate place; external blocks are added as they
 * come; place conflicts are listed before coach conflicts, each in candidate order.
 */
export function sessionConflicts(input: ConflictInput): SessionConflict[] {
  const family = new Set<string | null>(input.placeId === null ? [] : [input.placeId, ...input.relatedPlaceIds])
  const toInterval = (id: string, resourceId: string, start: Date, end: Date): Interval => ({
    id,
    resourceId,
    start,
    end,
  })
  const sessionBlocks = input.existing
    .filter((session) => family.has(session.placeId))
    .map((session) => toInterval(session.id, PLACE_RESOURCE, session.startAt, session.endAt))
  const externalBlocks = (input.external ?? [])
    .filter((block) => family.has(block.placeId))
    .map((block) => toInterval(block.id, PLACE_RESOURCE, block.start, block.end))
  const placeOverlaps = (candidates: readonly CandidateSession[], blocks: Interval[]) =>
    findOverlaps(
      candidates.map((c) => toInterval(c.key, PLACE_RESOURCE, c.startAt, c.endAt)),
      blocks,
      () => input.capacity,
    )
  const conflicts: SessionConflict[] = [
    ...placeOverlaps(
      input.candidates.filter((c) => c.keepsSlot !== true),
      [...sessionBlocks, ...externalBlocks],
    ),
    ...placeOverlaps(
      input.candidates.filter((c) => c.keepsSlot === true),
      sessionBlocks,
    ),
  ].map((conflict) => ({ key: conflict.candidateId, kind: 'place', conflictingIds: conflict.conflictingIds }))
  if (input.coachPersonId !== null) {
    const coachExisting = input.existing
      .filter((session) => session.coachPersonId === input.coachPersonId)
      .map((session) => toInterval(session.id, COACH_RESOURCE, session.startAt, session.endAt))
    const coachCandidates = input.candidates.map((c) => toInterval(c.key, COACH_RESOURCE, c.startAt, c.endAt))
    for (const conflict of findOverlaps(coachCandidates, coachExisting, () => 1)) {
      conflicts.push({ key: conflict.candidateId, kind: 'coach', conflictingIds: conflict.conflictingIds })
    }
  }
  return conflicts
}

// --- Cancellation notice (club spec glossary *Session cancellation*; #31) ---

export type RosterMember = { readonly personId: string; readonly role: 'participant' | 'coach' | 'assistant' }

export type CancellationAudience = {
  /** The group's memberships active on the session date. */
  readonly roster: readonly RosterMember[]
  /** The session's coach (null = unassigned). */
  readonly coachPersonId: string | null
  /** Birth dates of the participants (null = unknown). */
  readonly birthDates: ReadonlyMap<string, CalendarDate | null>
  /** Active guardians of each participant, by participant id. */
  readonly guardiansByWard: ReadonlyMap<string, readonly string[]>
  /** The `auth` user of every person with an account. */
  readonly userIds: ReadonlyMap<string, string>
  /** The session date: a participant is a minor unless known to be 18 on it. */
  readonly onDate: CalendarDate
  /** The user who cancelled; they are not notified of their own action. */
  readonly actorUserId: string | null
  /** The section's coordinators told of a coach's cancellation (`@vereino/core` `cancellationCoordinatorIds`, #139). */
  readonly coordinatorIds?: readonly string[]
}

/**
 * The persons whose accounts may receive the notice: participants, guardians of minors, the coaches, and the section's
 * coordinators of a coach's cancellation.
 */
export function cancellationPersonIds(audience: Omit<CancellationAudience, 'userIds' | 'actorUserId'>): string[] {
  const persons = new Set<string>(audience.coordinatorIds ?? [])
  for (const member of audience.roster) {
    persons.add(member.personId)
    if (member.role !== 'participant') continue
    const birthDate = audience.birthDates.get(member.personId) ?? null
    if (!countsAsMinorOn(birthDate, audience.onDate)) continue
    for (const guardian of audience.guardiansByWard.get(member.personId) ?? []) persons.add(guardian)
  }
  if (audience.coachPersonId !== null) persons.add(audience.coachPersonId)
  return [...persons].sort()
}

/**
 * The users notified of a cancellation (club spec glossary *Session cancellation*; #31 criterion): participants with
 * an account, the guardians (with an account) of every participant not known to be an adult, and the coaches — the
 * session's coach and the group's coaches and assistants — sorted, without the user who cancelled.
 */
export function cancellationRecipients(audience: CancellationAudience): string[] {
  const users = new Set<string>()
  for (const personId of cancellationPersonIds(audience)) {
    const userId = audience.userIds.get(personId)
    if (userId && userId !== audience.actorUserId) users.add(userId)
  }
  return [...users].sort()
}

/**
 * How many people a cancellation tells (the toast "Session canceled — {n} people notified", README M-04; E06-S15 #97):
 * the persons it concerns — in the app when they have an account, by e-mail when they have an address (J-003) —
 * without the person who cancelled.
 */
export function cancellationNotifiedCount(
  audience: Omit<CancellationAudience, 'userIds' | 'actorUserId'>,
  actorPersonId: string | null,
): number {
  return cancellationPersonIds(audience).filter((personId) => personId !== actorPersonId).length
}

/** The cancellation reason the member pages ask for (README M-04: 3–200 characters); the API itself takes 1–500. */
export const CANCEL_REASON_LIMITS = { min: 3, max: 200 } as const

export function cancelReasonProblem(reason: string): 'too_short' | 'too_long' | null {
  const length = reason.trim().length
  if (length < CANCEL_REASON_LIMITS.min) return 'too_short'
  return length > CANCEL_REASON_LIMITS.max ? 'too_long' : null
}

/**
 * The role a session is cancelled in under the club setting `coach_may_cancel` (#199, club spec DD-37): the acting
 * role, except that where coaches may not cancel, a coach cancels only through a coordinator or administrator grant
 * they also hold on the session (`plannerRole`); null when they hold none (403 `coach_cancel_disabled`).
 */
export function permittedCancelRole(
  coachMayCancel: boolean,
  actingRole: ActingRole,
  plannerRole: ActingRole | null,
): ActingRole | null {
  return actingRole !== 'coach' || coachMayCancel ? actingRole : plannerRole
}

/**
 * Whether a cancellation at `at` settles a session that has already ended as not held (#1948): its end is at or before
 * `at`. Such a cancellation says "the session did not take place" and announces nothing — no in-app, push or e-mail
 * notice that it "will not take place". The command decides it on the server, at the time it cancels; the member pages
 * use it only to pick the wording.
 */
export function cancelledAfterEnd(endAt: Date | string, at: Date): boolean {
  return new Date(endAt).getTime() <= at.getTime()
}

/** A session "needing a coach" (README M-02, B-15): planned, with no coach assigned. */
export function needsCoach(occurrence: { status: OccurrenceStatus; coachPersonId: string | null }): boolean {
  return occurrence.status === 'planned' && occurrence.coachPersonId === null
}
