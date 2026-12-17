// The training calendar of a pilot club (pilot club seed spec PL-REQ-07, PL-REQ-08, PL-REQ-09, *Proposed Solution* 3–4;
// #968): a weekly series per group, the 28 days of history before the anchor day (sessions closed with attendance,
// part of the absences declared by the guardian before the start, group 1's unsettled session), a past match of
// group 1 with its score, each group's next session with two declared absences, a cancelled session of group 1 in
// the second week, an upcoming match per group about 12 days ahead, a near away match two to four days ahead for each
// group of the test parent's children (parent lifts demo, #1686), a one-off training tomorrow when no group trains on the
// anchor day or the day after, and two training outlines. Dates are club-zone calendar dates with wall times;
// the writer turns them into instants. Everything follows from the slug, the profile and the anchor date (Q-PL06), so a
// re-run on a later day plans the same calendar. Texts are Polish data, not UI. Pure.
import { addCalendarDays, weekdayOf, type CalendarDate, type Weekday } from '@vereino/core'
import type {
  PilotPlanAbsence,
  PilotPlanAttendance,
  PilotPlanCalendar,
  PilotPlanDeclaration,
  PilotPlanGroup,
  PilotPlanGuardianship,
  PilotPlanMatch,
  PilotPlanOutline,
  PilotPlanPastSession,
  PilotPlanPerson,
  PilotPlanSlot,
  PilotPlanVenue,
  PilotWeekday,
} from '@/modules/foundation'
import { pickIndex, seededRng, type Rng } from './names'

/** How many days before the anchor day the history covers (the anchor day itself belongs to the generator). */
export const PILOT_HISTORY_DAYS = 28
/** About how many days ahead the upcoming matches are. */
export const PILOT_MATCH_DAYS_AHEAD = 12
/** The upcoming matches' declaration deadline: two days before the start, in minutes. */
export const PILOT_MATCH_CONFIRM_BY_MINUTES = 2 * 24 * 60
/** The share of present, late and absent children at a past session (the rest of 1 is absent). */
export const PILOT_PRESENT_SHARE = 0.8
export const PILOT_LATE_SHARE = 0.08
/** The share of absences the guardian declared before the start. */
export const PILOT_DECLARED_ABSENCE_SHARE = 0.5
/** Absences declared on each group's next session. */
export const PILOT_NEXT_ABSENCES = 2
export const PILOT_CANCEL_REASON = 'Boisko zajęte – zawody miejskie.'
/** Matches start at 10:00, each group two hours after the one before, and last 90 minutes. */
const MATCH_FIRST_START_MINUTES = 10 * 60
const MATCH_GROUP_STEP_MINUTES = 120
const MATCH_MINUTES = 90
const PAST_MATCH_SCORE = { home: 3, away: 1 } as const
/** The near away match (#1686) is two to four days after the anchor day: a weekend day of that window when it has one. */
export const PILOT_LIFTS_MATCH_MIN_DAYS = 2
export const PILOT_LIFTS_MATCH_MAX_DAYS = 4
/** Its declaration deadline: a day before the start, so after the anchor day. */
export const PILOT_LIFTS_MATCH_CONFIRM_BY_MINUTES = 24 * 60
/** The fictional away venue of the near match (never the club's own place). */
export const PILOT_AWAY_VENUE: Readonly<PilotPlanVenue> = {
  name: 'Boisko LKS Testowo',
  address: 'ul. Sportowa 1, 00-001 Testowo',
}
/** Near away matches start at 11:00 on a weekend day, 16:30 on a weekday; each further group 90 minutes later. */
const LIFTS_WEEKEND_START_MINUTES = 11 * 60
const LIFTS_WEEKDAY_START_MINUTES = 16 * 60 + 30
const LIFTS_GROUP_STEP_MINUTES = 90
const LIFTS_SLOTS = 3

const WEEKDAY_CODES: Record<PilotWeekday, Weekday> = {
  mon: 'MO',
  tue: 'TU',
  wed: 'WE',
  thu: 'TH',
  fri: 'FR',
  sat: 'SA',
  sun: 'SU',
}

/** The recurrence rule code (`MO`…`SU`) of a profile weekday. */
export function weekdayCode(day: PilotWeekday): Weekday {
  return WEEKDAY_CODES[day]
}

/** True when `group` trains on `date`. */
export function trainsOn(group: Pick<PilotPlanGroup, 'weekdays'>, date: CalendarDate): boolean {
  return group.weekdays.some((day) => weekdayCode(day) === weekdayOf(date))
}

/** `HH:MM` of a count of minutes after midnight. */
export function wallTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** Minutes after midnight of `HH:MM`. */
export function minutesOf(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
}

/** The dates of `group`'s training from `from` to `to` (inclusive), in order. */
export function trainingDates(group: PilotPlanGroup, from: CalendarDate, to: CalendarDate): CalendarDate[] {
  const dates: CalendarDate[] = []
  for (let date = from; date <= to; date = addCalendarDays(date, 1)) {
    if (trainsOn(group, date)) dates.push(date)
  }
  return dates
}

/** The first training date of `group` on or after `from` (a group trains at least once a week). */
function firstTrainingOnOrAfter(group: PilotPlanGroup, from: CalendarDate): CalendarDate {
  return trainingDates(group, from, addCalendarDays(from, 6))[0]
}

/** One child's attendance at a past session: about 80 % present, 8 % late, 12 % absent, half the absences declared. */
export function attendanceOutcome(rng: Rng, childKey: string, guardianKey: string): PilotPlanAttendance {
  const draw = rng()
  if (draw < PILOT_PRESENT_SHARE) return { childKey, actual: 'present', declaredByKey: null }
  if (draw < PILOT_PRESENT_SHARE + PILOT_LATE_SHARE) return { childKey, actual: 'late', declaredByKey: null }
  return { childKey, actual: 'absent', declaredByKey: rng() < PILOT_DECLARED_ABSENCE_SHARE ? guardianKey : null }
}

type Child = { key: string; guardianKey: string }

/** The children of each group in plan order, with the guardian who declares for them (the main payer). */
function childrenByGroup(
  persons: readonly PilotPlanPerson[],
  guardianships: readonly PilotPlanGuardianship[],
): Map<string, Child[]> {
  const guardianOf = new Map(guardianships.map((entry) => [entry.childKey, entry.guardianKey]))
  const byGroup = new Map<string, Child[]>()
  for (const person of persons) {
    if (person.role !== 'child') continue
    const groupKey = person.groupKey as string
    const list = byGroup.get(groupKey) ?? []
    list.push({ key: person.key, guardianKey: guardianOf.get(person.key) as string })
    byGroup.set(groupKey, list)
  }
  return byGroup
}

/**
 * The children whose guardian declares an absence on the next session: `count` distinct children chosen by `rng`,
 * preferring those not in the test parent's care (so the test parent's own view stays plain).
 */
export function absentChildren(rng: Rng, children: readonly Child[], testParentKey: string, count: number): Child[] {
  const others = children.filter((child) => child.guardianKey !== testParentKey)
  const pool = [...(others.length >= count ? others : children)]
  const chosen: Child[] = []
  while (chosen.length < count && pool.length > 0) chosen.push(...pool.splice(pickIndex(rng, pool.length), 1))
  return chosen.sort((a, b) => children.indexOf(a) - children.indexOf(b))
}

/** The latest date up to `to` on which `group` does not train (a group trains on four weekdays at most). */
function latestFreeDay(group: PilotPlanGroup, to: CalendarDate): CalendarDate {
  let date = to
  while (trainsOn(group, date)) date = addCalendarDays(date, -1)
  return date
}

/**
 * The upcoming match day of a group: the first day from `from` on which no group trains, else the first on which the
 * group itself does not train (within a week, so about 12 days ahead).
 */
export function matchDay(groups: readonly PilotPlanGroup[], group: PilotPlanGroup, from: CalendarDate): CalendarDate {
  const week = Array.from({ length: 7 }, (_, offset) => addCalendarDays(from, offset))
  return (
    week.find((date) => groups.every((entry) => !trainsOn(entry, date))) ??
    (week.find((date) => !trainsOn(group, date)) as CalendarDate)
  )
}

/**
 * The day of the near away match (#1686): the first Saturday or Sunday two to four days after `anchor`, else the
 * fourth day (after a Monday, a Saturday or a Sunday no weekend day falls in the window).
 */
export function liftsMatchDay(anchor: CalendarDate): CalendarDate {
  const window = Array.from({ length: PILOT_LIFTS_MATCH_MAX_DAYS - PILOT_LIFTS_MATCH_MIN_DAYS + 1 }, (_, offset) =>
    addCalendarDays(anchor, PILOT_LIFTS_MATCH_MIN_DAYS + offset),
  )
  return window.find((date) => ['SA', 'SU'].includes(weekdayOf(date))) ?? (window.at(-1) as CalendarDate)
}

/** The wall times of the near away match of the `order`-th group (from 0) on `date`; 90 minutes long. */
export function liftsMatchTimes(date: CalendarDate, order: number): { start: string; end: string } {
  const weekend = ['SA', 'SU'].includes(weekdayOf(date))
  const start =
    (weekend ? LIFTS_WEEKEND_START_MINUTES : LIFTS_WEEKDAY_START_MINUTES) +
    (order % LIFTS_SLOTS) * LIFTS_GROUP_STEP_MINUTES
  return { start: wallTime(start), end: wallTime(start + MATCH_MINUTES) }
}

/** The name of a near away match. */
export function liftsMatchName(groupName: string, opponentName: string): string {
  return `Mecz wyjazdowy: ${groupName} – ${opponentName}`
}

function matchTimes(group: PilotPlanGroup): { start: string; end: string } {
  const start = MATCH_FIRST_START_MINUTES + (group.index - 1) * MATCH_GROUP_STEP_MINUTES
  return { start: wallTime(start), end: wallTime(start + MATCH_MINUTES) }
}

function matchName(group: PilotPlanGroup, opponentName: string): string {
  return `Mecz: ${group.name} – ${opponentName}`
}

/** The training length of a group in minutes, within the outline's bounds (10–240). */
function sessionMinutes(group: Pick<PilotPlanGroup, 'start' | 'end'>): number {
  return Math.min(240, Math.max(10, minutesOf(group.end) - minutesOf(group.start)))
}

/** The series outline of group 1: dribbling and changing direction. */
export function seriesOutline(group: PilotPlanGroup): PilotPlanOutline {
  return {
    key: 'outline:series:1',
    groupKey: group.key,
    topic: 'Prowadzenie piłki i zmiana kierunku',
    goal: 'Doskonalenie prowadzenia piłki w biegu.',
    specificGoals: 'Prowadzenie piłki wewnętrzną i zewnętrzną częścią stopy; zmiana kierunku na sygnał trenera.',
    ageCategory: group.name,
    durationMinutes: sessionMinutes(group),
    equipment: 'Piłki (po jednej na zawodnika), pachołki, znaczniki, małe bramki.',
    exercises: [
      {
        part: 'warm_up',
        name: 'Berek z piłką',
        minutes: 10,
        organisation: 'Pole 20 × 20 m, każdy zawodnik z piłką.',
        coachingPoints: 'Piłka blisko nogi, głowa w górze.',
      },
      {
        part: 'main',
        name: 'Slalom między pachołkami',
        minutes: 15,
        organisation: 'Dwa rzędy po sześć pachołków, start na sygnał.',
        coachingPoints: 'Krótkie dotknięcia, zmiana nogi przy każdym pachołku.',
      },
      {
        part: 'main',
        name: 'Gra 3 na 3 na małe bramki',
        minutes: 20,
        organisation: 'Boisko 25 × 15 m, zmiana składów co 5 minut.',
        coachingPoints: 'Zmiana kierunku przed obrońcą, odwaga w dryblingu.',
      },
      {
        part: 'cool_down',
        name: 'Rozciąganie i podsumowanie',
        minutes: 5,
        organisation: 'Koło, zawodnicy z piłkami.',
        coachingPoints: 'Co dziś wyszło najlepiej?',
      },
    ],
  }
}

/** The session outline of group 2's next session: passing and receiving. */
export function sessionOutline(group: Pick<PilotPlanGroup, 'key' | 'name' | 'start' | 'end'>): PilotPlanOutline {
  return {
    key: 'outline:session:2',
    groupKey: group.key,
    topic: 'Podania i przyjęcie piłki',
    goal: 'Celne podanie wewnętrzną częścią stopy i przyjęcie kierunkowe.',
    specificGoals: 'Podanie po ziemi do partnera w ruchu; przyjęcie piłki w stronę wolnego pola.',
    ageCategory: group.name,
    durationMinutes: sessionMinutes(group),
    equipment: 'Piłki (po jednej na parę), pachołki, znaczniki.',
    exercises: [
      {
        part: 'warm_up',
        name: 'Podania w parach w truchcie',
        minutes: 10,
        organisation: 'Pary, odległość 8–10 m.',
        coachingPoints: 'Noga podporowa obok piłki, kostka usztywniona.',
      },
      {
        part: 'main',
        name: 'Trójkąty podań',
        minutes: 20,
        organisation: 'Trzy pachołki w trójkącie, zawodnik biegnie za podaniem.',
        coachingPoints: 'Przyjęcie kierunkowe, podanie w tempo partnera.',
      },
      {
        part: 'main',
        name: 'Gra 4 na 4 z zasadą dwóch podań',
        minutes: 25,
        organisation: 'Boisko 30 × 20 m, bramka liczy się po dwóch podaniach.',
        coachingPoints: 'Szukanie wolnego partnera, komunikacja.',
      },
      {
        part: 'cool_down',
        name: 'Żonglerka i rozciąganie',
        minutes: 5,
        organisation: 'Każdy z piłką.',
        coachingPoints: 'Spokojne zakończenie.',
      },
    ],
  }
}

/** Builds the calendar of a pilot club; `groups`, `persons` and `guardianships` are the plan's own. */
export function buildPilotCalendar(input: {
  slug: string
  anchorDate: CalendarDate
  groups: readonly PilotPlanGroup[]
  persons: readonly PilotPlanPerson[]
  guardianships: readonly PilotPlanGuardianship[]
  opponentName: string
  testParentKey: string
}): PilotPlanCalendar {
  const { anchorDate: anchor, groups } = input
  // A stream of its own, so the people of phase 1 keep their names whatever the calendar draws.
  const rng = seededRng(`pilot:${input.slug}:calendar`)
  const children = childrenByGroup(input.persons, input.guardianships)
  // Every group has at least one child (`childrenPerGroup` ≥ 1).
  const childrenOf = (group: PilotPlanGroup) => children.get(group.key) as Child[]
  const first = groups[0]
  const historyFrom = addCalendarDays(anchor, -PILOT_HISTORY_DAYS)
  const yesterday = addCalendarDays(anchor, -1)
  const slot = (key: string, group: PilotPlanGroup, date: CalendarDate): PilotPlanSlot => ({
    key,
    groupKey: group.key,
    date,
    start: group.start,
    end: group.end,
  })

  // Group 1's unsettled session: its latest past session two days or more before the anchor day, so it ended at
  // least 24 hours before any run on the anchor day (`UNSETTLED_AFTER_HOURS`).
  // Four weeks hold at least four sessions of a group that trains once a week.
  const unsettledDate = trainingDates(first, historyFrom, addCalendarDays(anchor, -2)).at(-1) as CalendarDate
  const pastSessions: PilotPlanPastSession[] = []
  for (const group of groups) {
    for (const date of trainingDates(group, historyFrom, yesterday)) {
      const settled = !(group === first && date === unsettledDate)
      pastSessions.push({
        ...slot(`occurrence:${String(group.index)}:${date}`, group, date),
        settled,
        attendance: settled
          ? childrenOf(group).map((child) => attendanceOutcome(rng, child.key, child.guardianKey))
          : [],
      })
    }
  }
  pastSessions.sort((a, b) => `${a.date}|${a.key}`.localeCompare(`${b.date}|${b.key}`))

  const pastMatchDate = latestFreeDay(first, addCalendarDays(anchor, -3))
  const pastMatch: PilotPlanMatch = {
    key: 'match:past:1',
    sessionKey: 'match:past:1:session',
    groupKey: first.key,
    date: pastMatchDate,
    ...matchTimes(first),
    name: matchName(first, input.opponentName),
    venue: null,
    score: { ...PAST_MATCH_SCORE },
    confirmByMinutesBefore: null,
    // One child missed the match, its absence declared by the guardian; everyone else played.
    attendance: childrenOf(first).map((child, offset, list) =>
      offset === list.length - 1 && list.length > 1
        ? { childKey: child.key, actual: 'absent', declaredByKey: child.guardianKey }
        : { childKey: child.key, actual: 'present', declaredByKey: null },
    ),
  }

  const nextSessions = groups.map((group) => {
    const date = firstTrainingOnOrAfter(group, addCalendarDays(anchor, 1))
    const absences: PilotPlanAbsence[] = absentChildren(
      rng,
      childrenOf(group),
      input.testParentKey,
      PILOT_NEXT_ABSENCES,
    ).map((child) => ({
      key: `absence:${String(group.index)}:${child.key.slice(child.key.lastIndexOf(':') + 1)}`,
      childKey: child.key,
      guardianKey: child.guardianKey,
    }))
    return { ...slot(`session:next:${String(group.index)}`, group, date), absences }
  })

  // The second week starts after the next session's week, so the cancelled session is never the next one.
  const cancelled = {
    ...slot('cancellation:1', first, firstTrainingOnOrAfter(first, addCalendarDays(anchor, 8))),
    reason: PILOT_CANCEL_REASON,
  }

  const matchFrom = addCalendarDays(anchor, PILOT_MATCH_DAYS_AHEAD)
  const upcomingMatches: PilotPlanMatch[] = groups.map((group) => ({
    key: `match:next:${String(group.index)}`,
    sessionKey: `match:next:${String(group.index)}:session`,
    groupKey: group.key,
    date: matchDay(groups, group, matchFrom),
    ...matchTimes(group),
    name: matchName(group, input.opponentName),
    venue: null,
    score: null,
    confirmByMinutesBefore: PILOT_MATCH_CONFIRM_BY_MINUTES,
    attendance: [],
  }))

  // The groups of the test parent's children, in group order (groups 1 and 2 of the plan).
  const testGroupKeys = new Set(
    input.guardianships
      .filter((entry) => entry.guardianKey === input.testParentKey)
      .map((entry) => (input.persons.find((person) => person.key === entry.childKey) as PilotPlanPerson).groupKey),
  )
  const liftsDate = liftsMatchDay(anchor)
  const liftsMatches: PilotPlanMatch[] = groups
    .filter((group) => testGroupKeys.has(group.key))
    .map((group, order) => ({
      key: `match:lifts:${String(group.index)}`,
      sessionKey: `match:lifts:${String(group.index)}:session`,
      groupKey: group.key,
      date: liftsDate,
      ...liftsMatchTimes(liftsDate, order),
      name: liftsMatchName(group.name, input.opponentName),
      venue: { ...PILOT_AWAY_VENUE },
      score: null,
      confirmByMinutesBefore: PILOT_LIFTS_MATCH_CONFIRM_BY_MINUTES,
      attendance: [],
    }))
  const testWards = new Set(
    input.guardianships.filter((entry) => entry.guardianKey === input.testParentKey).map((entry) => entry.childKey),
  )
  const liftsDeclarations: PilotPlanDeclaration[] = liftsMatches.flatMap((match) =>
    (children.get(match.groupKey) as Child[])
      .filter((child) => !testWards.has(child.key))
      .map((child) => ({
        key: `lifts:yes:${child.key.slice(child.key.indexOf(':') + 1)}`,
        sessionKey: match.sessionKey,
        childKey: child.key,
        guardianKey: child.guardianKey,
      })),
  )

  const tomorrow = addCalendarDays(anchor, 1)
  const trainsSoon = groups.some((group) => trainsOn(group, anchor) || trainsOn(group, tomorrow))
  const oneOff = trainsSoon
    ? null
    : {
        ...slot('oneoff:tomorrow', first, tomorrow),
        sessionKey: 'oneoff:tomorrow:session',
        name: `Trening: ${first.name}`,
      }

  return {
    series: groups.map((group) => ({
      key: `series:${String(group.index)}`,
      groupKey: group.key,
      name: `Trening: ${group.name}`,
      weekdays: [...group.weekdays],
      startsOn: historyFrom,
      start: group.start,
      end: group.end,
    })),
    pastSessions,
    unsettledKey: `occurrence:1:${unsettledDate}`,
    pastMatch,
    nextSessions,
    cancelled,
    upcomingMatches,
    liftsMatches,
    liftsDeclarations,
    oneOff,
    seriesOutline: seriesOutline(first),
    sessionOutline: groups.length > 1 ? sessionOutline(groups[1]) : null,
  }
}

/** Every natural key of a calendar (the ledger keys its writers record). */
export function pilotCalendarKeys(calendar: PilotPlanCalendar): string[] {
  return [
    ...calendar.series.map((series) => series.key),
    ...calendar.pastSessions.map((session) => session.key),
    calendar.pastMatch.key,
    calendar.pastMatch.sessionKey,
    ...calendar.nextSessions.flatMap((session) => [session.key, ...session.absences.map((absence) => absence.key)]),
    calendar.cancelled.key,
    ...calendar.upcomingMatches.flatMap((match) => [match.key, match.sessionKey]),
    ...calendar.liftsMatches.flatMap((match) => [match.key, match.sessionKey]),
    ...calendar.liftsDeclarations.map((entry) => entry.key),
    ...(calendar.oneOff ? [calendar.oneOff.key, calendar.oneOff.sessionKey] : []),
    calendar.seriesOutline.key,
    'outline:copies:1',
    ...(calendar.sessionOutline ? [calendar.sessionOutline.key] : []),
  ]
}

/** Planned calendar record counts per kind, for the dry run. */
export function pilotCalendarCounts(calendar: PilotPlanCalendar): Record<string, number> {
  const past = calendar.pastSessions
  return {
    series: calendar.series.length,
    pastSessions: past.length,
    pastAttendances: past.reduce((sum, session) => sum + session.attendance.length, 0),
    unsettledSessions: 1,
    matches: 1 + calendar.upcomingMatches.length,
    liftsMatches: calendar.liftsMatches.length,
    liftsDeclarations: calendar.liftsDeclarations.length,
    declaredAbsences: calendar.nextSessions.reduce((sum, session) => sum + session.absences.length, 0),
    cancelledSessions: 1,
    oneOffSessions: calendar.oneOff ? 1 : 0,
    outlines: calendar.sessionOutline ? 2 : 1,
  }
}
