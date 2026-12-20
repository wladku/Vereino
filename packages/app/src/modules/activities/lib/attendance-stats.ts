// Attendance statistics for the coach (E51, D-068; spec `.ai/specs/implemented/2026-12-17-vereino-coach-attendance-statistics.md`,
// phase 1, #1687): the pure counting rules behind `activitiesAttendanceStats` (`services/attendance-stats.ts`).
// Framework-free; the service keeps the scope, the club's time zone and the reads.
//
// The rules (spec *Domain Vocabulary*): only trainings count (the service reads training sessions only); a session is
// settled when its status is `done`; a child counts in a settled session when a coach's mark exists for them and they
// held a `participant` membership of the session's group on the club-zone day the session ran (the day of `start_at`,
// never the series slot `occurrence_date`: lesson `moved-session-keeps-occurrence-date`); late counts as present; an
// excused absence (`isExcused`, D-059) lowers the rate and is shown apart. A group's number pools its children's
// counted sessions (DD-ST04).
import {
  addCalendarDays,
  calendarDateInZone,
  calendarDaysBetween,
  calendarMonth,
  type CalendarDate,
} from '@vereino/core'
import type { OccurrenceStatus } from './activities-rules'
import type { SheetActual } from './attendance-sheet'
import { isExcused, type DeclarationStatus, type Declared } from './policy'

/** A `groups` season longer than this many days is not used; the default September–August season applies. */
export const ATTENDANCE_STATS_MAX_SEASON_DAYS = 400

/** The fading window: the 28 days ending today. */
export const FADING_WINDOW_DAYS = 28

/** The fewest counted sessions in the fading window before a child can be flagged (Q-ST03). */
export const FADING_MIN_SESSIONS = 3

/** The most unsettled sessions an answer lists (the total is always given). */
export const UNSETTLED_LIST_LIMIT = 20

/** An inclusive range of club-zone days. */
export type StatsRange = { from: CalendarDate; to: CalendarDate }

export type SeasonSource = 'season' | 'default'

/** A group's season as the statistics use it: the full range and where it came from. */
export type StatsSeason = StatsRange & { source: SeasonSource }

/** A training session as the service read it. */
export type StatsSession = {
  id: string
  groupId: string
  status: OccurrenceStatus
  startAt: Date
  endAt: Date
}

/** A coach's mark on a settled session, with the declaration columns `isExcused` reads. */
export type StatsMark = {
  occurrenceId: string
  personId: string
  actual: SheetActual
  declared: Declared
  declarationStatus: DeclarationStatus
  declaredAt: Date | null
}

/** A `participant` membership period of a group (`validTo` null = open). */
export type StatsParticipantPeriod = {
  groupId: string
  personId: string
  validFrom: CalendarDate
  validTo: CalendarDate | null
}

/** One counted session of one child. */
export type CountedEntry = {
  occurrenceId: string
  groupId: string
  personId: string
  /** The club-zone day the session ran. */
  date: CalendarDate
  startAt: Date
  attended: boolean
  excused: boolean
}

/** The numbers of one period. Percentages are whole, rounded half up; null without a counted session. */
export type PeriodBlock = {
  from: CalendarDate
  to: CalendarDate
  counted: number
  attended: number
  excused: number
  ratePct: number | null
  excusedPct: number | null
}

export type MissedSession = { occurrenceId: string; startAt: string; excused: boolean }

export type StatsPeriodKey = 'thisMonth' | 'lastMonth' | 'season'

export const STATS_PERIOD_KEYS: readonly StatsPeriodKey[] = ['thisMonth', 'lastMonth', 'season']

/** The periods a group's numbers are computed for, besides its season. */
export type CalendarPeriods = { thisMonth: StatsRange; lastMonth: StatsRange; last4Weeks: StatsRange }

/** `part ÷ whole` as a whole percent, rounded half up; null when `whole` is 0. */
export function percentOf(part: number, whole: number): number | null {
  if (whole <= 0) return null
  return Math.floor((200 * part + whole) / (2 * whole))
}

/** This month (its first day to today), the whole previous month and the 28 days ending today. */
export function calendarPeriods(today: CalendarDate): CalendarPeriods {
  return {
    thisMonth: { from: calendarMonth(today).from, to: today },
    lastMonth: calendarMonth(today, -1),
    last4Weeks: { from: addCalendarDays(today, -(FADING_WINDOW_DAYS - 1)), to: today },
  }
}

/** The 1 September – 31 August season that contains `today`. */
export function defaultSeason(today: CalendarDate): StatsRange {
  const year = Number(today.slice(0, 4))
  const startYear = today.slice(5, 7) >= '09' ? year : year - 1
  return { from: `${String(startYear)}-09-01`, to: `${String(startYear + 1)}-08-31` }
}

/**
 * A group's season: its `groups` season when it has started on or before today and spans at most 400 days (a season
 * that already ended keeps its own range), otherwise the default September–August season containing today.
 */
export function seasonOf(today: CalendarDate, season: StatsRange | null): StatsSeason {
  if (
    season &&
    season.from <= today &&
    season.from <= season.to &&
    calendarDaysBetween(season.from, season.to) + 1 <= ATTENDANCE_STATS_MAX_SEASON_DAYS
  ) {
    return { from: season.from, to: season.to, source: 'season' }
  }
  return { ...defaultSeason(today), source: 'default' }
}

/** A range cut to end today at the latest (numbers are counted up to today). */
export function upToToday(range: StatsRange, today: CalendarDate): StatsRange {
  return { from: range.from, to: range.to < today ? range.to : today }
}

function inRange(date: CalendarDate, range: StatsRange): boolean {
  return date >= range.from && date <= range.to
}

function heldOn(periods: readonly StatsParticipantPeriod[] | undefined, date: CalendarDate): boolean {
  return (periods ?? []).some(
    (period) => period.validFrom <= date && (period.validTo === null || period.validTo >= date),
  )
}

function periodKey(groupId: string, personId: string): string {
  return `${groupId}:${personId}`
}

/**
 * The counted sessions: one entry per mark on a settled (`done`) session whose person held a `participant`
 * membership of the session's group on the club-zone day it ran. Marks of other sessions, guests and persons outside
 * their membership window are dropped.
 */
export function countedEntries(
  sessions: readonly StatsSession[],
  marks: readonly StatsMark[],
  periods: readonly StatsParticipantPeriod[],
  timeZone: string,
): CountedEntry[] {
  // The club-zone day of each settled session, computed once per session, not once per mark (TEST-ST10, #1706).
  const settled = new Map(
    sessions
      .filter((session) => session.status === 'done')
      .map((session) => [session.id, { session, date: calendarDateInZone(session.startAt, timeZone) }]),
  )
  const byMember = new Map<string, StatsParticipantPeriod[]>()
  for (const period of periods) {
    const key = periodKey(period.groupId, period.personId)
    const list = byMember.get(key)
    if (list) list.push(period)
    else byMember.set(key, [period])
  }
  const entries: CountedEntry[] = []
  for (const mark of marks) {
    const found = settled.get(mark.occurrenceId)
    if (!found) continue
    const { session, date } = found
    if (!heldOn(byMember.get(periodKey(session.groupId, mark.personId)), date)) continue
    entries.push({
      occurrenceId: session.id,
      groupId: session.groupId,
      personId: mark.personId,
      date,
      startAt: session.startAt,
      attended: mark.actual === 'present' || mark.actual === 'late',
      excused: isExcused(mark, session.startAt),
    })
  }
  return entries
}

/** The numbers of the entries that fall in `range` (pooled: Σ attended ÷ Σ counted). */
export function tally(entries: readonly CountedEntry[], range: StatsRange): PeriodBlock {
  let counted = 0
  let attended = 0
  let excused = 0
  for (const entry of entries) {
    if (!inRange(entry.date, range)) continue
    counted += 1
    if (entry.attended) attended += 1
    if (entry.excused) excused += 1
  }
  return {
    from: range.from,
    to: range.to,
    counted,
    attended,
    excused,
    ratePct: percentOf(attended, counted),
    excusedPct: percentOf(excused, counted),
  }
}

/** Fading: at least 3 counted sessions in the window and fewer than half attended (exact, not the rounded percent). */
export function isFading(window: PeriodBlock): boolean {
  return window.counted >= FADING_MIN_SESSIONS && 2 * window.attended < window.counted
}

/** The counted sessions of `range` that were not attended, by start. */
export function missedSessions(entries: readonly CountedEntry[], range: StatsRange): MissedSession[] {
  return entries
    .filter((entry) => !entry.attended && inRange(entry.date, range))
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || a.occurrenceId.localeCompare(b.occurrenceId))
    .map((entry) => ({
      occurrenceId: entry.occurrenceId,
      startAt: entry.startAt.toISOString(),
      excused: entry.excused,
    }))
}

export type UnsettledSession = { occurrenceId: string; groupId: string; startAt: string }

/**
 * The unsettled sessions: `planned` sessions that ended before `now` and ran on a day inside their group's season (up
 * to today), by start. A session not yet ended, a settled or a cancelled one is none; an older one is not shown.
 */
export function unsettledSessions(
  sessions: readonly StatsSession[],
  seasons: ReadonlyMap<string, StatsRange>,
  now: Date,
  timeZone: string,
): UnsettledSession[] {
  return sessions
    .filter((session) => {
      if (session.status !== 'planned' || session.endAt.getTime() >= now.getTime()) return false
      const season = seasons.get(session.groupId)
      return season !== undefined && inRange(calendarDateInZone(session.startAt, timeZone), season)
    })
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || a.id.localeCompare(b.id))
    .map((session) => ({ occurrenceId: session.id, groupId: session.groupId, startAt: session.startAt.toISOString() }))
}

/** The child rows of a group view, before names are attached. */
export type ChildStats = {
  personId: string
  thisMonth: PeriodBlock
  lastMonth: PeriodBlock
  season: PeriodBlock
  last4Weeks: PeriodBlock
  fading: boolean
  missedThisMonth: MissedSession[]
}

/** The group's numbers: the pooled periods and, per child listed, the child's own. */
export type GroupStats = {
  thisMonth: PeriodBlock
  lastMonth: PeriodBlock
  season: PeriodBlock
  children: ChildStats[]
}

/**
 * The persons a group lists: those with a `participant` membership of the group open today (started on or before
 * today, not ended before it). A child who left is not listed; their sessions stay in the group's numbers.
 */
export function listedChildren(
  groupId: string,
  periods: readonly StatsParticipantPeriod[],
  today: CalendarDate,
): string[] {
  const ids = periods
    .filter(
      (period) =>
        period.groupId === groupId && period.validFrom <= today && (period.validTo === null || period.validTo >= today),
    )
    .map((period) => period.personId)
  return [...new Set(ids)]
}

/** One group's numbers from its counted entries (only that group's entries are read). */
export function groupStats(
  groupId: string,
  entries: readonly CountedEntry[],
  periods: readonly StatsParticipantPeriod[],
  season: StatsRange,
  today: CalendarDate,
): GroupStats {
  const own = entries.filter((entry) => entry.groupId === groupId)
  const calendar = calendarPeriods(today)
  const seasonRange = upToToday(season, today)
  const byPerson = new Map<string, CountedEntry[]>()
  for (const entry of own) {
    const list = byPerson.get(entry.personId)
    if (list) list.push(entry)
    else byPerson.set(entry.personId, [entry])
  }
  const children = listedChildren(groupId, periods, today).map((personId): ChildStats => {
    const mine = byPerson.get(personId) ?? []
    const last4Weeks = tally(mine, calendar.last4Weeks)
    return {
      personId,
      thisMonth: tally(mine, calendar.thisMonth),
      lastMonth: tally(mine, calendar.lastMonth),
      season: tally(mine, seasonRange),
      last4Weeks,
      fading: isFading(last4Weeks),
      missedThisMonth: missedSessions(mine, calendar.thisMonth),
    }
  })
  return {
    thisMonth: tally(own, calendar.thisMonth),
    lastMonth: tally(own, calendar.lastMonth),
    season: tally(own, seasonRange),
    children,
  }
}

/**
 * Children sorted from the lowest rate of `period`; children without a rate last; ties by display name, then id.
 */
export function sortChildren<T extends { personId: string; displayName: string } & Record<StatsPeriodKey, PeriodBlock>>(
  children: readonly T[],
  period: StatsPeriodKey,
): T[] {
  return [...children].sort((a, b) => {
    const left = a[period].ratePct
    const right = b[period].ratePct
    if (left !== right) {
      if (left === null) return 1
      if (right === null) return -1
      return left - right
    }
    return a.displayName.localeCompare(b.displayName) || a.personId.localeCompare(b.personId)
  })
}

/** The earliest day the statistics of these seasons need read (the seasons, last month and the fading window). */
export function readWindowStart(seasons: readonly StatsRange[], today: CalendarDate): CalendarDate {
  const calendar = calendarPeriods(today)
  return [calendar.lastMonth.from, calendar.last4Weeks.from, ...seasons.map((season) => season.from)].reduce(
    (earliest, day) => (day < earliest ? day : earliest),
  )
}

// --- Phase 2 (#1706): the coach's Start card and the staff list of groups ---

/** The most groups one statistics answer counts; a larger reach must pick a section (as `activitiesAttendanceSummary`). */
export const ATTENDANCE_STATS_MAX_GROUPS = 200

/** The page size of the staff list of groups when the caller names none, and the largest it accepts. */
export const ATTENDANCE_STATS_PAGE_SIZE = 50
export const ATTENDANCE_STATS_MAX_PAGE_SIZE = 100

/**
 * Blocks of several groups pooled into one (Σ attended ÷ Σ counted, DD-ST04): the range spans the earliest `from` and
 * the latest `to`; without a block it is `fallback` with nothing counted.
 */
export function poolBlocks(blocks: readonly PeriodBlock[], fallback: StatsRange): PeriodBlock {
  let from = blocks.length > 0 ? blocks[0].from : fallback.from
  let to = blocks.length > 0 ? blocks[0].to : fallback.to
  let counted = 0
  let attended = 0
  let excused = 0
  for (const block of blocks) {
    if (block.from < from) from = block.from
    if (block.to > to) to = block.to
    counted += block.counted
    attended += block.attended
    excused += block.excused
  }
  return {
    from,
    to,
    counted,
    attended,
    excused,
    ratePct: percentOf(attended, counted),
    excusedPct: percentOf(excused, counted),
  }
}

/** The counted entries of each group. */
export function entriesByGroup(entries: readonly CountedEntry[]): Map<string, CountedEntry[]> {
  const byGroup = new Map<string, CountedEntry[]>()
  for (const entry of entries) {
    const list = byGroup.get(entry.groupId)
    if (list) list.push(entry)
    else byGroup.set(entry.groupId, [entry])
  }
  return byGroup
}

/** A group's line in the staff list and on the Start card: this month and its own season (up to today). */
export type GroupSummary = { thisMonth: PeriodBlock; season: PeriodBlock }

/** Each group's summary, from the entries of all of them (one read for every group, never one per group). */
export function groupSummaries(
  entries: readonly CountedEntry[],
  seasons: ReadonlyMap<string, StatsRange>,
  today: CalendarDate,
): Map<string, GroupSummary> {
  const byGroup = entriesByGroup(entries)
  const thisMonth = calendarPeriods(today).thisMonth
  const summaries = new Map<string, GroupSummary>()
  for (const [groupId, season] of seasons) {
    const own = byGroup.get(groupId) ?? []
    summaries.set(groupId, { thisMonth: tally(own, thisMonth), season: tally(own, upToToday(season, today)) })
  }
  return summaries
}

/** The Start card's numbers across the coach's groups: this month and the seasons, each group with its own season. */
export function overviewOf(summaries: ReadonlyMap<string, GroupSummary>, today: CalendarDate): GroupSummary {
  const all = [...summaries.values()]
  return {
    thisMonth: poolBlocks(
      all.map((summary) => summary.thisMonth),
      calendarPeriods(today).thisMonth,
    ),
    season: poolBlocks(
      all.map((summary) => summary.season),
      upToToday(defaultSeason(today), today),
    ),
  }
}

/** How many unsettled sessions each group has. */
export function unsettledCounts(unsettled: readonly UnsettledSession[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const session of unsettled) counts.set(session.groupId, (counts.get(session.groupId) ?? 0) + 1)
  return counts
}

/** The staff list's order: by section name, then group name, then id (stable across pages). */
export function sortGroupRows<T extends { groupId: string; groupName: string; sectionName: string }>(
  rows: readonly T[],
): T[] {
  return [...rows].sort(
    (a, b) =>
      a.sectionName.localeCompare(b.sectionName) ||
      a.groupName.localeCompare(b.groupName) ||
      a.groupId.localeCompare(b.groupId),
  )
}

/** One page of `items` (S6.4): `page` from 1; a page past the end is empty. */
export function pageOf<T>(
  items: readonly T[],
  page: number,
  pageSize: number,
): { items: T[]; total: number; page: number; pageSize: number; totalPages: number } {
  const start = (page - 1) * pageSize
  return {
    items: items.slice(start, start + pageSize),
    total: items.length,
    page,
    pageSize,
    totalPages: Math.ceil(items.length / pageSize),
  }
}

/**
 * Whether the person held a `participant` period of the group overlapping `range` (the groups of the guardian's and
 * the member's view: open or closed, so a child who changed group mid-season sees both; phase 3, #1707).
 */
export function heldDuring(
  periods: readonly StatsParticipantPeriod[],
  groupId: string,
  personId: string,
  range: StatsRange,
): boolean {
  return periods.some(
    (period) =>
      period.groupId === groupId &&
      period.personId === personId &&
      period.validFrom <= range.to &&
      (period.validTo === null || period.validTo >= range.from),
  )
}

/** One person's numbers in one group (the guardian's and the member's view): never the fading flag or group numbers. */
export type PersonGroupStats = {
  thisMonth: PeriodBlock
  lastMonth: PeriodBlock
  season: PeriodBlock
  missedThisMonth: MissedSession[]
}

/** The person's own numbers in the group, from the counted entries (only that person's and group's are read). */
export function personGroupStats(
  groupId: string,
  personId: string,
  entries: readonly CountedEntry[],
  season: StatsRange,
  today: CalendarDate,
): PersonGroupStats {
  const mine = entries.filter((entry) => entry.groupId === groupId && entry.personId === personId)
  const calendar = calendarPeriods(today)
  return {
    thisMonth: tally(mine, calendar.thisMonth),
    lastMonth: tally(mine, calendar.lastMonth),
    season: tally(mine, upToToday(season, today)),
    missedThisMonth: missedSessions(mine, calendar.thisMonth),
  }
}
