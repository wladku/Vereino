// The refresh plan of a pilot club (pilot club refresh spec PF-REQ-03…07, *Proposed Solution* 3.3–4, PF-D05, PF-D06;
// #1608): from what the club holds (the facts each module read from its own tables) and the anchor (today in the club's
// zone), every write a refresh makes, each with a natural key `refresh:<anchor>:…`, each only when it is missing:
// - the planned sessions of the found groups dated before the anchor that no person touched are closed with attendance
//   (any age, so no older open session stays a reminder; Q-PF01), except group 1's latest series session two or more
//   days back, which stays open for the Obecność reminder, and group 1's sessions of the day before (not a reminder
//   for most of the day; the next refresh holds or closes them; Q-PF02). Chosen by date only, so every refresh of the
//   same day plans the same writes;
// - two guardian declarations on each found group's next session (a one-off or match this plan adds counts, so a
//   second refresh of the day finds them; #1724), a cancellation in group 1's second week, an upcoming
//   match per team group, a past match of the oldest team group, a one-off training tomorrow when groups 1 and 2 have no session
//   today or tomorrow, a session outline on group 2's next session and the copy of group 1's series outline;
// - the parent lifts demo (#1686): a near away match two to four days ahead for each team group of the test parent's
//   children without an away match in the next four days and, while lifts are on, an open offer and an open request
//   of two families who joined lifts on the first of them;
// - phase 2: this month's charges, a fully open previous month paid except three, a thread per stale group
//   (`refresh-fees-messages.ts`).
// Texts and shares come from the seed's calendar module. Pure: the facts carry the clock.
import { addCalendarDays, normalizeLocalTime, weekdayOf, zonedInstant, type CalendarDate } from '@vereino/core'
import type {
  PilotRefreshAttendance,
  PilotRefreshFacts,
  PilotRefreshGroup,
  PilotRefreshLiftsDemo,
  PilotRefreshOneOff,
  PilotRefreshPlan,
  PilotRefreshSeries,
  PilotRefreshSession,
} from '@/modules/foundation'
import {
  PILOT_CANCEL_REASON,
  PILOT_DECLARED_ABSENCE_SHARE,
  PILOT_AWAY_VENUE,
  PILOT_HISTORY_DAYS,
  PILOT_LATE_SHARE,
  PILOT_LIFTS_MATCH_CONFIRM_BY_MINUTES,
  PILOT_LIFTS_MATCH_MAX_DAYS,
  PILOT_MATCH_CONFIRM_BY_MINUTES,
  PILOT_MATCH_DAYS_AHEAD,
  PILOT_NEXT_ABSENCES,
  PILOT_PRESENT_SHARE,
  liftsMatchDay,
  liftsMatchName,
  liftsMatchTimes,
  minutesOf,
  sessionOutline,
  wallTime,
} from './calendar'
import { pickIndex, seededRng, type Rng } from './names'
import {
  PILOT_LIFT_OFFER_NOTE,
  PILOT_LIFT_OFFER_PLACE,
  PILOT_LIFT_PICKUP_LEAD_MINUTES,
  PILOT_LIFT_REQUEST_MESSAGE,
  PILOT_LIFT_REQUEST_PLACE,
  PILOT_LIFT_SEATS,
} from './plan'
import { refreshFees, refreshThreads } from './refresh-fees-messages'

/** The opponent a refresh adds for its matches when the club has none (Q-PF04). */
export const PILOT_REFRESH_OPPONENT_NAME = 'Rywal (test)'
/** Group 1's open session is its latest series session at least this many days before the anchor. */
export const REFRESH_HELD_MIN_DAYS = 2
/** No cancellation is added while a session of the next days is already cancelled. */
export const REFRESH_CANCELLED_WINDOW_DAYS = 14
/** The cancelled session is one of group 1 in the second week: days 8 to 14 after the anchor. */
export const REFRESH_CANCEL_FROM_DAY = 8
/** No upcoming match is added while the group has one in the next days. */
export const REFRESH_MATCH_WINDOW_DAYS = 21
/** No past match is added while group 1 had one in the last days; it is placed three days back or more. */
export const REFRESH_PAST_MATCH_DAYS = 14
export const REFRESH_PAST_MATCH_MIN_DAYS = 3
const PAST_MATCH_SCORE = { home: 3, away: 1 } as const
const MATCH_FIRST_START_MINUTES = 10 * 60
const MATCH_GROUP_STEP_MINUTES = 120
/** Matches start at 10:00, 12:00 … 18:00 (group index modulo five) and last 90 minutes. */
const MATCH_SLOTS = 5
const MATCH_MINUTES = 90

export type RefreshPlanOutcome = { ok: true; plan: PilotRefreshPlan } | { ok: false; reason: 'no_groups' | 'no_coach' }

/** A found group with its index (from 1) and its weekly training series. */
type FoundGroup = PilotRefreshGroup & { index: number; seriesRow: PilotRefreshSeries }

type Planner = {
  facts: PilotRefreshFacts
  anchor: CalendarDate
  key: (...parts: string[]) => string
  found: FoundGroup[]
  sessionsOf: (groupId: string) => PilotRefreshSession[]
  testCoachId: string
  warnings: string[]
}

/** The participants of `group` on `date` (memberships valid that day), in roster order. */
export function participantsOn(group: Pick<PilotRefreshGroup, 'participants'>, date: CalendarDate): string[] {
  return group.participants
    .filter((member) => member.validFrom <= date && (member.validTo === null || member.validTo >= date))
    .map((member) => member.personId)
}

/** True when `series` has a session on `date`. */
export function seriesTrainsOn(series: Pick<PilotRefreshSeries, 'weekdays'>, date: CalendarDate): boolean {
  return series.weekdays.includes(weekdayOf(date))
}

/** One person's attendance at a closed session: about 80 % present, 8 % late, 12 % absent, half the absences declared. */
export function refreshAttendance(rng: Rng, personId: string, guardianId: string | null): PilotRefreshAttendance {
  const draw = rng()
  if (draw < PILOT_PRESENT_SHARE) return { personId, actual: 'present', declaredById: null }
  if (draw < PILOT_PRESENT_SHARE + PILOT_LATE_SHARE) return { personId, actual: 'late', declaredById: null }
  const declared = guardianId !== null && rng() < PILOT_DECLARED_ABSENCE_SHARE
  return { personId, actual: 'absent', declaredById: declared ? guardianId : null }
}

function attendanceOf(p: Planner, seed: string, group: FoundGroup, date: CalendarDate): PilotRefreshAttendance[] {
  const rng = seededRng(`${p.anchor}:${seed}`)
  return participantsOn(group, date).map((personId) =>
    refreshAttendance(rng, personId, p.facts.guardianOf[personId] ?? null),
  )
}

function byStart(a: PilotRefreshSession, b: PilotRefreshSession): number {
  return a.startAt.localeCompare(b.startAt) || a.id.localeCompare(b.id)
}

/** The found groups: active groups with a weekly training series, oldest first (groups 1 and 2 are the first two). */
export function foundGroups(facts: Pick<PilotRefreshFacts, 'groups' | 'series'>): FoundGroup[] {
  const found: FoundGroup[] = []
  for (const group of facts.groups) {
    const seriesRow = facts.series.find((entry) => entry.groupId === group.id)
    if (seriesRow) found.push({ ...group, index: found.length + 1, seriesRow })
  }
  return found
}

/** Group 1's open session: its latest planned, untouched series session two or more days before the anchor. */
function heldSession(p: Planner): PilotRefreshSession | null {
  const last = addCalendarDays(p.anchor, -REFRESH_HELD_MIN_DAYS)
  const candidates = p
    .sessionsOf(p.found[0].id)
    .filter((session) => session.series && session.status === 'planned' && !session.touched && session.date <= last)
  return candidates.sort(byStart).at(-1) ?? null
}

function closeSessions(p: Planner, held: PilotRefreshSession | null): PilotRefreshPlan['close'] {
  const yesterday = addCalendarDays(p.anchor, -1)
  const close: PilotRefreshPlan['close'] = []
  for (const group of p.found) {
    for (const session of p.sessionsOf(group.id)) {
      if (session.status !== 'planned' || session.touched || session.date >= p.anchor) continue
      if (session.id === held?.id) continue
      // Group 1's sessions of yesterday stay open: tomorrow's refresh holds the latest of them or closes them.
      if (group.index === 1 && session.date === yesterday) continue
      close.push({
        key: p.key('close', session.id),
        occurrenceId: session.id,
        markedById: session.coachPersonId ?? p.testCoachId,
        attendance: attendanceOf(p, session.id, group, session.date),
        // The club's team is `away` on an away match (the score route's rule), so it wins there too.
        score: session.type !== 'match' ? null : session.away ? { home: 1, away: 3 } : { ...PAST_MATCH_SCORE },
      })
    }
  }
  return close
}

/**
 * The first planned series session of a group dated after `anchor` (the same all day, at least an hour after any run).
 * Never a one-off: the refresh adds its own one-offs (the training tomorrow, the matches, the near away match of the
 * lifts demo, whose children all declared "yes", #1686) only after it chose the next sessions, so a one-off taken as
 * the next session on the following run would get two more absences and the refresh would never settle (#1722).
 */
export function nextSessionOf(
  sessions: readonly PilotRefreshSession[],
  groupId: string,
  anchor: CalendarDate,
): PilotRefreshSession | null {
  return (
    sessions
      .filter(
        (session) =>
          session.groupId === groupId &&
          session.status === 'planned' &&
          session.series &&
          !session.away &&
          session.date > anchor,
      )
      .sort(byStart)[0] ?? null
  )
}

function nextSession(p: Planner, groupId: string): PilotRefreshSession | null {
  return nextSessionOf(p.sessionsOf(groupId), groupId, p.anchor)
}

/** A group's next session after a refresh: one the club has, or a one-off training or match the same refresh adds. */
export type NextRefreshSession =
  { kind: 'existing'; session: PilotRefreshSession } | { kind: 'planned'; entry: PilotRefreshOneOff }

/**
 * The group's next session as the next refresh of the same day will see it (#1724): the first of `nextSessionOf` and
 * the sessions the plan adds (`planned`: upcoming home matches and the one-off training; never a past or an away one).
 * An added session wins only when it starts strictly earlier, so a second refresh picks the same session.
 */
export function nextRefreshSession(
  sessions: readonly PilotRefreshSession[],
  planned: readonly PilotRefreshOneOff[],
  groupId: string,
  anchor: CalendarDate,
  timeZone: string,
): NextRefreshSession | null {
  const existing = nextSessionOf(sessions, groupId, anchor)
  const added = planned
    .filter((entry) => entry.groupId === groupId && entry.past === null && entry.venue === null && entry.date > anchor)
    .map((entry) => ({
      entry,
      startAt: zonedInstant(entry.date, normalizeLocalTime(entry.start), timeZone).toISOString(),
    }))
    .sort((a, b) => a.startAt.localeCompare(b.startAt))[0]
  if (added && (!existing || added.startAt < existing.startAt)) return { kind: 'planned', entry: added.entry }
  return existing ? { kind: 'existing', session: existing } : null
}

/** The natural key of a planned session without the plan's `refresh:<anchor>:` prefix (`oneoff`, `match:next:<group>`). */
function plannedKeyPart(p: Planner, key: string): string {
  return key.slice(p.key().length + 1)
}

function absences(p: Planner, planned: readonly PilotRefreshOneOff[]): PilotRefreshPlan['absences'] {
  const rows: PilotRefreshPlan['absences'] = []
  const testWards = new Set(p.facts.testParentWardIds)
  for (const group of p.found) {
    const next = nextRefreshSession(p.sessionsOf(group.id), planned, group.id, p.anchor, p.facts.timeZone)
    if (!next) {
      p.warnings.push(`no_next_session:${group.id}`)
      continue
    }
    // A session the same refresh adds has no declarations yet; its id is the ledger's `<key>:session`.
    const target =
      next.kind === 'existing'
        ? {
            occurrenceId: next.session.id,
            sessionKey: null,
            keyPart: next.session.id,
            date: next.session.date,
            declaredNo: next.session.declaredNo,
            marked: next.session.attendancePersonIds,
          }
        : {
            occurrenceId: null,
            sessionKey: next.entry.key,
            keyPart: plannedKeyPart(p, next.entry.key),
            date: next.entry.date,
            declaredNo: 0,
            marked: [],
          }
    const need = PILOT_NEXT_ABSENCES - target.declaredNo
    if (need <= 0) continue
    const marked = new Set(target.marked)
    const free = participantsOn(group, target.date).filter(
      (personId) => !marked.has(personId) && personId in p.facts.guardianOf,
    )
    // The test parent's own wards are chosen last, so the test parent's view stays plain.
    const others = free.filter((personId) => !testWards.has(personId))
    const pool = others.length >= need ? others : free
    const rng = seededRng(`${p.anchor}:${target.keyPart}`)
    const chosen: string[] = []
    while (chosen.length < need && pool.length > 0) chosen.push(...pool.splice(pickIndex(rng, pool.length), 1))
    if (chosen.length < need) p.warnings.push(`too_few_participants:${group.id}`)
    for (const personId of chosen) {
      rows.push({
        key: p.key('absence', target.keyPart, personId),
        occurrenceId: target.occurrenceId,
        sessionKey: target.sessionKey,
        personId,
        guardianId: p.facts.guardianOf[personId],
      })
    }
  }
  return rows
}

function inDays(date: CalendarDate, from: CalendarDate, to: CalendarDate): boolean {
  return date >= from && date <= to
}

function cancellation(p: Planner): PilotRefreshPlan['cancellation'] {
  const windowEnd = addCalendarDays(p.anchor, REFRESH_CANCELLED_WINDOW_DAYS)
  const alreadyCancelled = p.found.some((group) =>
    p
      .sessionsOf(group.id)
      .some((session) => session.status === 'cancelled' && session.date > p.anchor && session.date <= windowEnd),
  )
  if (alreadyCancelled) return null
  const from = addCalendarDays(p.anchor, REFRESH_CANCEL_FROM_DAY)
  const session = p
    .sessionsOf(p.found[0].id)
    .filter(
      (entry) => entry.series && entry.status === 'planned' && !entry.touched && inDays(entry.date, from, windowEnd),
    )
    .sort(byStart)[0]
  if (!session) {
    p.warnings.push('no_session_to_cancel')
    return null
  }
  return { key: p.key('cancel'), occurrenceId: session.id, reason: PILOT_CANCEL_REASON }
}

/** True when the group has a live match from `from` to `to`; only home or only away ones when `away` is given. */
function hasMatch(p: Planner, groupId: string, from: CalendarDate, to: CalendarDate, away?: boolean): boolean {
  return p
    .sessionsOf(groupId)
    .some(
      (session) =>
        session.type === 'match' &&
        session.status !== 'cancelled' &&
        (away === undefined || session.away === away) &&
        inDays(session.date, from, to),
    )
}

/** The first day from `from` (within a week) when no found group trains, else when `group` itself does not. */
export function refreshMatchDay(
  allSeries: readonly Pick<PilotRefreshSeries, 'weekdays'>[],
  series: Pick<PilotRefreshSeries, 'weekdays'>,
  from: CalendarDate,
): CalendarDate | null {
  const week = Array.from({ length: 7 }, (_, offset) => addCalendarDays(from, offset))
  return (
    week.find((date) => allSeries.every((entry) => !seriesTrainsOn(entry, date))) ??
    week.find((date) => !seriesTrainsOn(series, date)) ??
    null
  )
}

function matchTimes(index: number): { start: string; end: string } {
  const start = MATCH_FIRST_START_MINUTES + ((index - 1) % MATCH_SLOTS) * MATCH_GROUP_STEP_MINUTES
  return { start: wallTime(start), end: wallTime(start + MATCH_MINUTES) }
}

function oneOffBase(p: Planner, group: FoundGroup) {
  return {
    groupId: group.id,
    sectionId: group.seriesRow.sectionId,
    placeId: group.seriesRow.placeId,
    coachPersonId: p.testCoachId,
    venue: null,
  }
}

function matches(p: Planner): PilotRefreshOneOff[] {
  const opponent = p.facts.opponentName ?? PILOT_REFRESH_OPPONENT_NAME
  const allSeries = p.found.map((group) => group.seriesRow)
  const rows: PilotRefreshOneOff[] = []
  const upcomingFrom = addCalendarDays(p.anchor, PILOT_MATCH_DAYS_AHEAD)
  for (const group of p.found) {
    if (group.kind !== 'team') continue
    // The near away matches of the lifts demo are not the regular upcoming match.
    if (hasMatch(p, group.id, p.anchor, addCalendarDays(p.anchor, REFRESH_MATCH_WINDOW_DAYS), false)) continue
    const date = refreshMatchDay(allSeries, group.seriesRow, upcomingFrom)
    if (!date) {
      p.warnings.push(`no_match_day:${group.id}`)
      continue
    }
    rows.push({
      key: p.key('match', 'next', group.id),
      ...oneOffBase(p, group),
      name: `Mecz: ${group.name} – ${opponent}`,
      type: 'match',
      date,
      ...matchTimes(group.index),
      confirmByMinutesBefore: PILOT_MATCH_CONFIRM_BY_MINUTES,
      past: null,
    })
  }
  // The past match: the oldest found team group's (matches are refused on class groups); none without a team group.
  const first = p.found.find((group) => group.kind === 'team')
  const pastFrom = addCalendarDays(p.anchor, -REFRESH_PAST_MATCH_DAYS)
  if (first && !hasMatch(p, first.id, pastFrom, addCalendarDays(p.anchor, -1))) {
    // The latest day three days back or more when the group does not train.
    let date = addCalendarDays(p.anchor, -REFRESH_PAST_MATCH_MIN_DAYS)
    while (date >= pastFrom && seriesTrainsOn(first.seriesRow, date)) date = addCalendarDays(date, -1)
    if (date < pastFrom) p.warnings.push('no_past_match_day')
    else {
      rows.push({
        key: p.key('match', 'past'),
        ...oneOffBase(p, first),
        name: `Mecz: ${first.name} – ${opponent}`,
        type: 'match',
        date,
        ...matchTimes(first.index),
        confirmByMinutesBefore: null,
        past: {
          score: { ...PAST_MATCH_SCORE },
          attendance: attendanceOf(p, 'match:past', first, date),
          markedById: p.testCoachId,
        },
      })
    }
  }
  return rows
}

/** The found team groups with a ward of the test parent on the anchor day, in group order. */
export function testParentGroups<T extends Pick<FoundGroup, 'kind' | 'participants'>>(
  found: readonly T[],
  testParentWardIds: readonly string[],
  anchor: CalendarDate,
): T[] {
  const wards = new Set(testParentWardIds)
  return found.filter(
    (group) => group.kind === 'team' && participantsOn(group, anchor).some((personId) => wards.has(personId)),
  )
}

/** A live away match of the group dated after the anchor and at most four days ahead, else null. */
function nearAwayMatch(p: Planner, groupId: string): PilotRefreshSession | null {
  const to = addCalendarDays(p.anchor, PILOT_LIFTS_MATCH_MAX_DAYS)
  return (
    p
      .sessionsOf(groupId)
      .filter(
        (session) =>
          session.type === 'match' &&
          session.away &&
          session.status === 'planned' &&
          session.date > p.anchor &&
          session.date <= to,
      )
      .sort(byStart)[0] ?? null
  )
}

/** The near away match of each test group without one in the next four days (#1686). */
function liftsMatches(p: Planner): PilotRefreshOneOff[] {
  const opponent = p.facts.opponentName ?? PILOT_REFRESH_OPPONENT_NAME
  const date = liftsMatchDay(p.anchor)
  return testParentGroups(p.found, p.facts.testParentWardIds, p.anchor).flatMap((group, order) =>
    nearAwayMatch(p, group.id)
      ? []
      : [
          {
            key: p.key('match', 'lifts', group.id),
            ...oneOffBase(p, group),
            placeId: null,
            venue: { ...PILOT_AWAY_VENUE },
            name: liftsMatchName(group.name, opponent),
            type: 'match' as const,
            date,
            ...liftsMatchTimes(date, order),
            confirmByMinutesBefore: PILOT_LIFTS_MATCH_CONFIRM_BY_MINUTES,
            past: null,
          },
        ],
  )
}

/** A guardian's final "yes" for each participant of each new lifts match with a guardian, never a test parent's ward. */
function liftsDeclarations(p: Planner, matches: readonly PilotRefreshOneOff[]): PilotRefreshPlan['liftsDeclarations'] {
  const testWards = new Set(p.facts.testParentWardIds)
  return matches.flatMap((match) => {
    const group = p.found.find((entry) => entry.id === match.groupId) as FoundGroup
    return participantsOn(group, match.date)
      .filter((personId) => !testWards.has(personId) && personId in p.facts.guardianOf)
      .map((personId) => ({
        key: p.key('lifts', 'yes', match.groupId, personId),
        matchKey: match.key,
        personId,
        guardianId: p.facts.guardianOf[personId],
      }))
  })
}

/**
 * The lifts demo on the first new lifts match: while lifts are on, the first two families of its group (in roster
 * order) who joined lifts and are not the test parent — the first offers seats, the second asks for their child.
 */
function liftsDemo(p: Planner, matches: readonly PilotRefreshOneOff[]): PilotRefreshLiftsDemo | null {
  const match = matches.at(0)
  if (!match || !p.facts.liftsEnabled) return null
  const group = p.found.find((entry) => entry.id === match.groupId) as FoundGroup
  const testWards = new Set(p.facts.testParentWardIds)
  const testParents = new Set([...testWards].flatMap((wardId) => p.facts.guardiansOf[wardId] ?? []))
  const joined = new Set(p.facts.liftsJoinedIds)
  const families: { guardianId: string; wardId: string }[] = []
  for (const wardId of participantsOn(group, match.date)) {
    if (testWards.has(wardId)) continue
    const guardianId = (p.facts.guardiansOf[wardId] ?? []).find(
      (id) => joined.has(id) && !testParents.has(id) && !families.some((entry) => entry.guardianId === id),
    )
    if (guardianId) families.push({ guardianId, wardId })
  }
  if (families.length < 2) {
    p.warnings.push(`no_lifts_families:${group.id}`)
    return null
  }
  const [driver, requester] = families
  return {
    matchKey: match.key,
    groupId: match.groupId,
    sectionId: match.sectionId,
    sessionEndAt: zonedInstant(match.date, normalizeLocalTime(match.end), p.facts.timeZone).toISOString(),
    offer: {
      key: p.key('lifts', 'offer'),
      driverId: driver.guardianId,
      seats: PILOT_LIFT_SEATS,
      pickupPlace: PILOT_LIFT_OFFER_PLACE,
      pickupTime: wallTime(minutesOf(match.start) - PILOT_LIFT_PICKUP_LEAD_MINUTES),
      note: PILOT_LIFT_OFFER_NOTE,
    },
    request: {
      key: p.key('lifts', 'request'),
      requesterId: requester.guardianId,
      passengerIds: [requester.wardId],
      pickupPlace: PILOT_LIFT_REQUEST_PLACE,
      message: PILOT_LIFT_REQUEST_MESSAGE,
    },
    noticeAcks: [driver, requester].map((entry) => ({
      key: p.key('lifts', 'notice', entry.guardianId),
      personId: entry.guardianId,
    })),
  }
}

function oneOff(p: Planner): PilotRefreshOneOff | null {
  const tomorrow = addCalendarDays(p.anchor, 1)
  const busy = p.found
    .slice(0, 2)
    .some((group) =>
      p
        .sessionsOf(group.id)
        .some((session) => session.status === 'planned' && inDays(session.date, p.anchor, tomorrow)),
    )
  if (busy) return null
  const first = p.found[0]
  return {
    key: p.key('oneoff'),
    ...oneOffBase(p, first),
    name: `Trening dodatkowy: ${first.name}`,
    type: 'training',
    date: tomorrow,
    start: first.seriesRow.start,
    end: first.seriesRow.end,
    confirmByMinutesBefore: null,
    past: null,
  }
}

function sessionOutlinePlan(p: Planner): PilotRefreshPlan['sessionOutline'] {
  const second = p.found[1]
  if (!second) return null
  const next = nextSession(p, second.id)
  if (!next || next.hasOutline) return null
  const outline = sessionOutline({ key: second.id, name: second.name, start: next.start, end: next.end })
  return {
    key: p.key('outline', 'session'),
    occurrenceId: next.id,
    groupId: second.id,
    sectionId: second.seriesRow.sectionId,
    outline: { ...outline, key: p.key('outline', 'session'), groupKey: second.id },
  }
}

function outlineCopies(p: Planner): PilotRefreshPlan['outlineCopies'] {
  const seriesId = p.found[0].seriesRow.id
  if (!p.facts.outlinedSeriesIds.includes(seriesId)) return null
  const missing = p
    .sessionsOf(p.found[0].id)
    .some(
      (session) =>
        session.activityId === seriesId &&
        session.status === 'planned' &&
        session.date > p.anchor &&
        !session.hasOutline,
    )
  return missing ? { key: p.key('outline_copies'), seriesId } : null
}

/** Builds the refresh plan of a club from its facts; refuses a club with no found group or no coach to mark with. */
export function buildRefreshPlan(facts: PilotRefreshFacts): RefreshPlanOutcome {
  const found = foundGroups(facts)
  if (found.length === 0) return { ok: false, reason: 'no_groups' }
  const first = found[0]
  const testCoachId = facts.testCoachIds[0] ?? first.seriesRow.coachPersonId ?? first.coachIds[0] ?? null
  if (!testCoachId) return { ok: false, reason: 'no_coach' }
  const foundIds = new Set(found.map((group) => group.id))
  const byGroup = new Map<string, PilotRefreshSession[]>()
  for (const session of facts.sessions) {
    if (!foundIds.has(session.groupId)) continue
    byGroup.set(session.groupId, [...(byGroup.get(session.groupId) ?? []), session])
  }
  const anchor = facts.anchorDate
  const p: Planner = {
    facts,
    anchor,
    key: (...parts) => ['refresh', anchor, ...parts].join(':'),
    found,
    sessionsOf: (groupId) => byGroup.get(groupId) ?? [],
    testCoachId,
    warnings: [],
  }
  const held = heldSession(p)
  if (!held) p.warnings.push('no_session_to_hold')
  const close = closeSessions(p, held)
  // The sessions this plan adds come first: a group's next session may be one of them (#1724).
  const plannedMatches = matches(p)
  const plannedOneOff = oneOff(p)
  const plannedAbsences = absences(p, [...plannedMatches, ...(plannedOneOff ? [plannedOneOff] : [])])
  const plan: PilotRefreshPlan = {
    anchorDate: anchor,
    timeZone: facts.timeZone,
    groups: found.map(({ id, name, kind }) => ({ id, name, kind })),
    testCoachId,
    opponentId: facts.opponentId,
    opponentName: facts.opponentName ?? PILOT_REFRESH_OPPONENT_NAME,
    close,
    heldSessionId: held?.id ?? null,
    absences: plannedAbsences,
    cancellation: cancellation(p),
    matches: plannedMatches,
    liftsMatches: [],
    liftsDeclarations: [],
    liftsDemo: null,
    oneOff: plannedOneOff,
    sessionOutline: sessionOutlinePlan(p),
    outlineCopies: outlineCopies(p),
    fees: refreshFees(facts, p.key),
    threads: refreshThreads(facts, found, { key: p.key, testCoachId, participantsOn }),
    warnings: p.warnings,
  }
  plan.liftsMatches = liftsMatches(p)
  plan.liftsDeclarations = liftsDeclarations(p, plan.liftsMatches)
  plan.liftsDemo = liftsDemo(p, plan.liftsMatches)
  return { ok: true, plan }
}

/** True when the plan adds a match against the opponent while the club has none (`groups.refresh_structure` adds it). */
export function refreshNeedsOpponent(plan: PilotRefreshPlan): boolean {
  return plan.opponentId === null && plan.matches.length + plan.liftsMatches.length > 0
}

/** Every natural key of the plan (unique, at most 200 characters, the ledger's key pattern). */
export function refreshPlanKeys(plan: PilotRefreshPlan): string[] {
  return [
    ...plan.close.map((entry) => entry.key),
    ...plan.absences.map((entry) => entry.key),
    ...(plan.cancellation ? [plan.cancellation.key] : []),
    ...plan.matches.map((entry) => entry.key),
    ...plan.liftsMatches.map((entry) => entry.key),
    ...plan.liftsDeclarations.map((entry) => entry.key),
    ...(plan.liftsDemo
      ? [plan.liftsDemo.offer.key, plan.liftsDemo.request.key, ...plan.liftsDemo.noticeAcks.map((entry) => entry.key)]
      : []),
    ...(plan.oneOff ? [plan.oneOff.key] : []),
    ...(plan.sessionOutline ? [plan.sessionOutline.key] : []),
    ...(plan.outlineCopies ? [plan.outlineCopies.key] : []),
    ...(plan.fees.generation ? [plan.fees.generation.key] : []),
    ...plan.fees.payments.map((entry) => entry.key),
    ...plan.threads.map((entry) => entry.key),
  ]
}

/** The planned writes per kind, for a dry run. */
export function refreshPlanCounts(plan: PilotRefreshPlan, filled: number): Record<string, number> {
  return {
    filledSessions: filled,
    closedSessions: plan.close.length,
    declaredAbsences: plan.absences.length,
    cancellations: plan.cancellation ? 1 : 0,
    matches: plan.matches.length,
    liftsMatches: plan.liftsMatches.length,
    liftsDeclarations: plan.liftsDeclarations.length,
    liftsOffers: plan.liftsDemo ? 1 : 0,
    liftsRequests: plan.liftsDemo ? 1 : 0,
    oneOffs: plan.oneOff ? 1 : 0,
    sessionOutlines: plan.sessionOutline ? 1 : 0,
    outlineCopies: plan.outlineCopies ? 1 : 0,
    opponents: refreshNeedsOpponent(plan) ? 1 : 0,
    chargeGenerations: plan.fees.generation ? 1 : 0,
    payments: plan.fees.payments.length,
    unpaidPersons: plan.fees.unpaidPersonIds.length,
    threads: plan.threads.length,
  }
}

/** A session of the refresh output: its group's name, date and wall times. */
export type RefreshSummarySession = {
  group: string
  date: string
  start: string
  end: string
  occurrenceId: string | null
}

export type RefreshSummary = {
  anchorDate: string
  groups: { id: string; name: string }[]
  testCoach: { personId: string }
  /** The Obecność reminder: the held session. */
  openSession: RefreshSummarySession | null
  nextSessions: (RefreshSummarySession & { declaredAbsences: number })[]
  cancelledSession: (RefreshSummarySession & { reason: string | null }) | null
  upcomingMatches: (RefreshSummarySession & { confirmByHoursBefore: number | null })[]
  /** The near away match of the test parent's first group for the lifts demo (#1686): new, else the one ahead. */
  liftsMatch: RefreshSummarySession | null
  pastMatch: RefreshSummarySession | null
  todayOrTomorrow: RefreshSummarySession | null
}

/**
 * The dates the pilot guide refers to, after the refresh: the facts' sessions as they were plus the plan's writes
 * (a planned one-off has no id yet; `idOf` gives the ledger's id of a written key).
 */
export function refreshSummary(
  facts: PilotRefreshFacts,
  plan: PilotRefreshPlan,
  idOf: (key: string) => string | null,
): RefreshSummary {
  const names = new Map(plan.groups.map((group) => [group.id, group.name]))
  const sessionById = new Map(facts.sessions.map((session) => [session.id, session]))
  const fromSession = (session: PilotRefreshSession): RefreshSummarySession => ({
    group: names.get(session.groupId) as string,
    date: session.date,
    start: session.start,
    end: session.end,
    occurrenceId: session.id,
  })
  const fromOneOff = (entry: PilotRefreshOneOff): RefreshSummarySession => ({
    group: names.get(entry.groupId) as string,
    date: entry.date,
    start: entry.start,
    end: entry.end,
    occurrenceId: idOf(`${entry.key}:session`),
  })
  const anchor = facts.anchorDate
  const found = facts.sessions.filter((session) => names.has(session.groupId)).sort(byStart)
  const planned = [...plan.matches, ...(plan.oneOff ? [plan.oneOff] : [])]
  const nextSessions = plan.groups.flatMap((group) => {
    const next = nextRefreshSession(found, planned, group.id, anchor, plan.timeZone)
    if (!next) return []
    if (next.kind === 'planned') {
      const added = plan.absences.filter((entry) => entry.sessionKey === next.entry.key).length
      return [{ ...fromOneOff(next.entry), declaredAbsences: added }]
    }
    const added = plan.absences.filter((entry) => entry.occurrenceId === next.session.id).length
    return [{ ...fromSession(next.session), declaredAbsences: next.session.declaredNo + added }]
  })
  const windowEnd = addCalendarDays(anchor, REFRESH_CANCELLED_WINDOW_DAYS)
  const cancelledExisting = found.find(
    (session) => session.status === 'cancelled' && session.date > anchor && session.date <= windowEnd,
  )
  const cancelledPlanned = plan.cancellation ? sessionById.get(plan.cancellation.occurrenceId) : undefined
  const cancelled = cancelledPlanned ?? cancelledExisting
  const matchEnd = addCalendarDays(anchor, REFRESH_MATCH_WINDOW_DAYS)
  const upcomingMatches = plan.groups.flatMap((group): RefreshSummary['upcomingMatches'] => {
    const planned = plan.matches.find((entry) => entry.groupId === group.id && entry.past === null)
    if (planned)
      return [{ ...fromOneOff(planned), confirmByHoursBefore: (planned.confirmByMinutesBefore as number) / 60 }]
    const existing = found.find(
      (session) =>
        session.groupId === group.id &&
        session.type === 'match' &&
        !session.away &&
        session.status !== 'cancelled' &&
        inDays(session.date, anchor, matchEnd),
    )
    return existing ? [{ ...fromSession(existing), confirmByHoursBefore: null }] : []
  })
  const plannedLifts = plan.liftsMatches.at(0)
  const liftsGroup = testParentGroups(foundGroups(facts), facts.testParentWardIds, anchor).at(0)
  const existingLifts = found.find(
    (session) =>
      session.groupId === liftsGroup?.id &&
      session.type === 'match' &&
      session.away &&
      session.status === 'planned' &&
      session.date > anchor &&
      session.date <= addCalendarDays(anchor, PILOT_LIFTS_MATCH_MAX_DAYS),
  )
  const plannedPast = plan.matches.find((entry) => entry.past !== null)
  const pastGroup = plan.groups.find((group) => group.kind === 'team')
  const existingPast = found
    .filter(
      (session) =>
        session.groupId === pastGroup?.id &&
        session.type === 'match' &&
        session.status !== 'cancelled' &&
        inDays(session.date, addCalendarDays(anchor, -REFRESH_PAST_MATCH_DAYS), addCalendarDays(anchor, -1)),
    )
    .at(-1)
  const tomorrow = addCalendarDays(anchor, 1)
  const todayOrTomorrow = plan.oneOff
    ? fromOneOff(plan.oneOff)
    : (() => {
        const session = found.find(
          (entry) =>
            plan.groups.slice(0, 2).some((group) => group.id === entry.groupId) &&
            entry.status === 'planned' &&
            inDays(entry.date, anchor, tomorrow),
        )
        return session ? fromSession(session) : null
      })()
  const held = plan.heldSessionId ? sessionById.get(plan.heldSessionId) : undefined
  return {
    anchorDate: plan.anchorDate,
    groups: plan.groups.map(({ id, name }) => ({ id, name })),
    testCoach: { personId: plan.testCoachId },
    openSession: held ? fromSession(held) : null,
    nextSessions,
    cancelledSession: cancelled
      ? { ...fromSession(cancelled), reason: plan.cancellation && cancelledPlanned ? plan.cancellation.reason : null }
      : null,
    upcomingMatches,
    liftsMatch: plannedLifts ? fromOneOff(plannedLifts) : existingLifts ? fromSession(existingLifts) : null,
    pastMatch: plannedPast ? fromOneOff(plannedPast) : existingPast ? fromSession(existingPast) : null,
    todayOrTomorrow,
  }
}

/** The 28 days the refresh fills, as the first and the last date (the anchor day itself belongs to the generator). */
export function refreshHistoryWindow(anchor: CalendarDate): { from: CalendarDate; to: CalendarDate } {
  return { from: addCalendarDays(anchor, -PILOT_HISTORY_DAYS), to: addCalendarDays(anchor, -1) }
}

/** The most clubs one `--slugs` run refreshes. */
export const REFRESH_MAX_SLUGS = 20

export type RefreshArgsProblem = { option: string; problem: string }

/**
 * The clubs of a `seed-pilot --refresh` run from its options: exactly one of `--slug` and `--slugs` (comma-separated,
 * trimmed, lower-cased, duplicates dropped, at most 20), and no `--profile` (a refresh reads no profile, Q-PF05).
 */
export function refreshSlugs(values: {
  slug?: unknown
  slugs?: unknown
  profile?: unknown
}): { ok: true; slugs: string[] } | { ok: false; problems: RefreshArgsProblem[] } {
  const problems: RefreshArgsProblem[] = []
  if (values.profile !== undefined) problems.push({ option: 'profile', problem: 'not_with_refresh' })
  const one = typeof values.slug === 'string' ? values.slug.trim().toLowerCase() : ''
  const many =
    typeof values.slugs === 'string'
      ? values.slugs
          .split(',')
          .map((entry) => entry.trim().toLowerCase())
          .filter((entry) => entry.length > 0)
      : []
  if (one && many.length > 0) problems.push({ option: 'slugs', problem: 'not_with_slug' })
  else if (!one && many.length === 0) problems.push({ option: 'slug', problem: 'required' })
  const slugs = [...new Set(one ? [one] : many)]
  if (slugs.length > REFRESH_MAX_SLUGS) problems.push({ option: 'slugs', problem: 'too_many' })
  return problems.length > 0 ? { ok: false, problems } : { ok: true, slugs }
}
