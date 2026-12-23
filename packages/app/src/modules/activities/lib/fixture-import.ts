// The fixture import's pure rules (fixture import spec `.ai/specs/2026-12-19-vereino-fixture-import.md`, phase 1;
// REQ-FI01…FI04, REQ-FI06; DD-FI03…DD-FI09, DD-FI12): the template's header aliases (Polish and English), the date and
// time of a row, our own team's detection, the fixture key, and the classification of every row against a snapshot of
// the team's existing matches. Also the stamp of a writable row and the text the preview hash is computed over
// (DD-FI07). No I/O: the preview service and the import command load the snapshot and check conflicts; the page runs
// `previewDigestText` in the browser to hash the rows the coordinator keeps.
import {
  calendarDateInZone,
  isCalendarDate,
  normalizeTeamName,
  zonedInstant,
  type CalendarDate,
  type ImportCell,
  type ImportSheet,
} from '@vereino/core'

/** At most this many fixture rows a file (spec *Limits*); more answers 422 `fixture_too_large`. */
export const FIXTURE_MAX_ROWS = 200
export const MATCH_MINUTES_DEFAULT = 120
export const MATCH_MINUTES_MIN = 30
export const MATCH_MINUTES_MAX = 300
export const FIXTURE_TEAM_MAX = 200
export const FIXTURE_VENUE_MAX = 200
export const FIXTURE_ROUND_MAX = 50
/** The activity name and a typed venue name are cut to the columns' form limits. */
const ACTIVITY_NAME_MAX = 200
const TYPED_VENUE_MAX = 120

export const FIXTURE_COLUMNS = ['date', 'time', 'home', 'away', 'venue', 'round'] as const
export type FixtureColumn = (typeof FIXTURE_COLUMNS)[number]
export const REQUIRED_FIXTURE_COLUMNS: readonly FixtureColumn[] = ['date', 'time', 'home', 'away']

/** Header names per column, compared in `normalizeTeamName` form (case, diacritics and spacing ignored). */
export const FIXTURE_HEADER_ALIASES: Readonly<Record<FixtureColumn, readonly string[]>> = {
  date: ['data', 'date', 'dzien'],
  time: ['godzina', 'time', 'godz', 'kick off'],
  home: ['gospodarz', 'gospodarze', 'home', 'home team'],
  away: ['gosc', 'goscie', 'away', 'away team'],
  venue: ['miejsce', 'venue', 'boisko', 'stadion'],
  round: ['kolejka', 'round'],
}

export type FixtureColumns = Partial<Record<FixtureColumn, number>>

/** The column index of each known header (the first match wins) and the required columns the header lacks. */
export function fixtureColumns(header: readonly string[]): { columns: FixtureColumns; missing: FixtureColumn[] } {
  const columns: FixtureColumns = {}
  header.forEach((name, index) => {
    const normalized = normalizeTeamName(name)
    const column = FIXTURE_COLUMNS.find((id) => FIXTURE_HEADER_ALIASES[id].includes(normalized))
    if (column && columns[column] === undefined) columns[column] = index
  })
  return { columns, missing: REQUIRED_FIXTURE_COLUMNS.filter((column) => columns[column] === undefined) }
}

/** A readable fixture: date in the club zone, wall time `HH:MM`, both team names as written. */
export type Fixture = {
  rowNo: number
  date: CalendarDate
  time: string
  home: string
  away: string
  venue: string | null
  round: string | null
}

export type FixtureRowErrorCode =
  | 'date_invalid'
  | 'time_missing'
  | 'time_invalid'
  | 'teams_missing'
  | 'same_team_twice'
  | 'duplicate_in_file'
  | 'place_required'
  | 'place_unknown'

export type FixtureRowError = { code: FixtureRowErrorCode; column: FixtureColumn | null }

/** The cells of a row as text, for an unreadable row's display. */
export type FixtureRawCells = { date: string | null; time: string | null; home: string | null; away: string | null }

export type ReadFixtureRow =
  | { rowNo: number; fixture: Fixture; error?: undefined; raw?: undefined }
  | { rowNo: number; fixture: null; error: FixtureRowError; raw: FixtureRawCells }

const DAY_MS = 86_400_000
const EXCEL_1900_EPOCH = Date.UTC(1899, 11, 30)
/** Serials before 1900-03-01 count from one day later (Excel's phantom 1900-02-29). */
const EXCEL_1900_EARLY_EPOCH = Date.UTC(1899, 11, 31)
const EXCEL_1904_EPOCH = Date.UTC(1904, 0, 1)

function cellText(cell: ImportCell | undefined): string | null {
  if (cell === null || cell === undefined) return null
  const text = String(cell).trim()
  return text === '' ? null : text
}

/** A date cell: an XLSX serial (1900 or 1904 system), `dd.mm.yyyy` or `yyyy-mm-dd`; null when unreadable. */
export function parseFixtureDate(cell: ImportCell | undefined, date1904: boolean): CalendarDate | null {
  if (typeof cell === 'number') {
    const days = Math.floor(cell)
    if (days < 1) return null
    const epoch = date1904 ? EXCEL_1904_EPOCH : days >= 61 ? EXCEL_1900_EPOCH : EXCEL_1900_EARLY_EPOCH
    return new Date(epoch + days * DAY_MS).toISOString().slice(0, 10)
  }
  const text = cellText(cell)
  if (!text) return null
  const dotted = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text)
  const candidate = dotted
    ? `${dotted[3]}-${dotted[2].padStart(2, '0')}-${dotted[1].padStart(2, '0')}`
    : /^\d{4}-\d{2}-\d{2}$/.test(text)
      ? text
      : null
  return candidate && isCalendarDate(candidate) ? candidate : null
}

/**
 * A time cell: an XLSX time (the fraction of a day; a date-and-time serial keeps its fraction) or `H:MM`, `HH:MM`,
 * `HH.MM` (optional seconds). `missing` for an empty cell, `invalid` for anything else unreadable.
 */
export function parseFixtureTime(cell: ImportCell | undefined): string {
  if (typeof cell === 'number') {
    const minutes = Math.round((cell - Math.floor(cell)) * 1440)
    if (minutes >= 1440) return 'invalid'
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  }
  const text = cellText(cell)
  if (!text) return 'missing'
  const match = /^(\d{1,2})[:.](\d{2})(?::\d{2})?$/.exec(text)
  if (!match) return 'invalid'
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return 'invalid'
  return `${String(hour).padStart(2, '0')}:${match[2]}`
}

/** Reads every data row of the sheet into a fixture or a row error naming the column. */
export function readFixtureSheet(sheet: ImportSheet, columns: FixtureColumns): ReadFixtureRow[] {
  return sheet.rows.map((row) => {
    const cell = (column: FixtureColumn): ImportCell | undefined => {
      const index = columns[column]
      return index === undefined ? undefined : row.cells[index]
    }
    const raw: FixtureRawCells = {
      date: cellText(cell('date')),
      time: cellText(cell('time')),
      home: cellText(cell('home')),
      away: cellText(cell('away')),
    }
    const fail = (code: FixtureRowErrorCode, column: FixtureColumn | null): ReadFixtureRow => ({
      rowNo: row.rowNo,
      fixture: null,
      error: { code, column },
      raw,
    })
    const date = parseFixtureDate(cell('date'), sheet.date1904)
    if (!date) return fail('date_invalid', 'date')
    const time = parseFixtureTime(cell('time'))
    if (time === 'missing') return fail('time_missing', 'time')
    if (time === 'invalid') return fail('time_invalid', 'time')
    const home = raw.home?.slice(0, FIXTURE_TEAM_MAX) ?? null
    const away = raw.away?.slice(0, FIXTURE_TEAM_MAX) ?? null
    if (!home || !away || !normalizeTeamName(home) || !normalizeTeamName(away)) {
      return fail('teams_missing', home && normalizeTeamName(home) ? 'away' : 'home')
    }
    if (normalizeTeamName(home) === normalizeTeamName(away)) return fail('same_team_twice', 'away')
    return {
      rowNo: row.rowNo,
      fixture: {
        rowNo: row.rowNo,
        date,
        time,
        home,
        away,
        venue: cellText(cell('venue'))?.slice(0, FIXTURE_VENUE_MAX) ?? null,
        round: cellText(cell('round'))?.slice(0, FIXTURE_ROUND_MAX) ?? null,
      },
    }
  })
}

/**
 * DD-FI05: the team names of the readable rows (one spelling per normalized name, the first seen; the most frequent
 * first, then by name) and our own team, detected as the only name present in every row (null for none or several).
 */
export function detectTeams(fixtures: readonly Fixture[]): { teamNames: string[]; detected: string | null } {
  const counts = new Map<string, { name: string; rows: Set<number> }>()
  for (const fixture of fixtures) {
    for (const name of [fixture.home, fixture.away]) {
      const key = normalizeTeamName(name)
      const entry = counts.get(key) ?? { name, rows: new Set<number>() }
      entry.rows.add(fixture.rowNo)
      counts.set(key, entry)
    }
  }
  const entries = [...counts.values()].sort((a, b) => b.rows.size - a.rows.size || a.name.localeCompare(b.name))
  const inEvery = fixtures.length > 0 ? entries.filter((entry) => entry.rows.size === fixtures.length) : []
  return { teamNames: entries.map((entry) => entry.name), detected: inEvery.length === 1 ? inEvery[0].name : null }
}

/** The spelling of `name` among the file's team names (normalized comparison), or null when no row has it. */
export function resolveOurTeam(teamNames: readonly string[], name: string): string | null {
  const wanted = normalizeTeamName(name)
  return teamNames.find((candidate) => normalizeTeamName(candidate) === wanted) ?? null
}

export type FixtureSide = 'H' | 'A'

/** DD-FI03: `v1|yyyy-mm-dd|H or A|norm(opponent)`. */
export function fixtureKey(date: CalendarDate, side: FixtureSide, opponent: string): string {
  return `v1|${date}|${side}|${normalizeTeamName(opponent)}`
}

/** The part of a key that is not its date: the pairing a postponed match keeps (DD-FI12). */
function pairingOf(key: string): string {
  return key.split('|').slice(2).join('|')
}

export type FixtureClassification =
  'new' | 'adopted' | 'updated' | 'unchanged' | 'moved' | 'conflict' | 'past' | 'not_our_team' | 'error'

/** The classifications a commit writes when the coordinator keeps the row. */
export const WRITABLE_CLASSIFICATIONS: readonly FixtureClassification[] = ['new', 'adopted', 'updated', 'moved']

export function isWritable(classification: FixtureClassification): boolean {
  return WRITABLE_CLASSIFICATIONS.includes(classification)
}

export type FixtureChange = 'start' | 'end' | 'place' | 'venue'

/** A live `match` of the team with its one live session (the snapshot the rows are classified against). */
export type ExistingMatch = {
  activityId: string
  occurrenceId: string
  key: string | null
  startAt: Date
  endAt: Date
  placeId: string | null
  venueName: string | null
  isAway: boolean
  /** The opponent external team's name; null when the match has none. */
  opponentName: string | null
  status: 'planned' | 'done' | 'cancelled'
  /** The session has attendance or a score: a postponement never moves it (DD-FI12). */
  blocked: boolean
  /** The session's `updated_at` (ISO), part of the stamp: an edit since the preview makes it stale. */
  updatedAt: string
}

export type ExistingRef = {
  activityId: string
  occurrenceId: string
  startAt: string
  endAt: string
  updatedAt: string
}

/** What a writable row writes. */
export type FixtureTarget = {
  startAt: string
  endAt: string
  placeId: string | null
  venueName: string | null
  isAway: boolean
  opponent: string
  name: string
  description: string | null
}

export type ClassifiedFixture = {
  rowNo: number
  fixture: Fixture
  classification: FixtureClassification
  key?: string
  changes?: FixtureChange[]
  error?: FixtureRowError
  existing?: ExistingRef
  /** A hand-typed match on the same date that might be this fixture but is not adopted (DD-FI04). */
  possibleMatch?: ExistingRef
  target?: FixtureTarget
}

export type ClassifyContext = {
  /** Our team's spelling in the file (`resolveOurTeam`). */
  ourTeam: string
  /** The form's home place: the default for a home row without a venue. */
  homePlaceId: string | null
  /** The club's bookable places by `normalizeTeamName(name)`. */
  places: ReadonlyMap<string, string>
  matchMinutes: number
  timeZone: string
  now: Date
  existing: readonly ExistingMatch[]
}

function refOf(match: ExistingMatch): ExistingRef {
  return {
    activityId: match.activityId,
    occurrenceId: match.occurrenceId,
    startAt: match.startAt.toISOString(),
    endAt: match.endAt.toISOString(),
    updatedAt: match.updatedAt,
  }
}

function changesOf(match: ExistingMatch, target: FixtureTarget): FixtureChange[] {
  const changes: FixtureChange[] = []
  if (match.startAt.toISOString() !== target.startAt) changes.push('start')
  if (match.endAt.toISOString() !== target.endAt) changes.push('end')
  if (match.placeId !== target.placeId) changes.push('place')
  if ((match.venueName ?? null) !== target.venueName) changes.push('venue')
  return changes
}

type Prepared =
  | { kind: 'done'; row: ClassifiedFixture }
  | {
      kind: 'open'
      fixture: Fixture
      key: string
      side: FixtureSide
      opponent: string
      startAt: Date
      endAt: Date
      placeId: string | null
    }

function prepare(fixture: Fixture, context: ClassifyContext, seen: Set<string>): Prepared {
  const our = normalizeTeamName(context.ourTeam)
  const side: FixtureSide | null =
    normalizeTeamName(fixture.home) === our ? 'H' : normalizeTeamName(fixture.away) === our ? 'A' : null
  if (!side) return { kind: 'done', row: { rowNo: fixture.rowNo, fixture, classification: 'not_our_team' } }
  const opponent = side === 'H' ? fixture.away : fixture.home
  const key = fixtureKey(fixture.date, side, opponent)
  const error = (code: FixtureRowErrorCode, column: FixtureColumn | null): Prepared => ({
    kind: 'done',
    row: { rowNo: fixture.rowNo, fixture, key, classification: 'error', error: { code, column } },
  })
  if (seen.has(key)) return error('duplicate_in_file', 'date')
  seen.add(key)
  let placeId: string | null = null
  if (side === 'H') {
    if (fixture.venue) {
      placeId = context.places.get(normalizeTeamName(fixture.venue)) ?? null
      if (!placeId) return error('place_unknown', 'venue')
    } else if (context.homePlaceId) placeId = context.homePlaceId
    else return error('place_required', 'venue')
  }
  const startAt = zonedInstant(fixture.date, fixture.time, context.timeZone)
  const endAt = new Date(startAt.getTime() + context.matchMinutes * 60_000)
  if (startAt.getTime() < context.now.getTime()) {
    return { kind: 'done', row: { rowNo: fixture.rowNo, fixture, key, classification: 'past' } }
  }
  return { kind: 'open', fixture, key, side, opponent, startAt, endAt, placeId }
}

function targetOf(open: Extract<Prepared, { kind: 'open' }>, existing: ExistingMatch | null): FixtureTarget {
  const { fixture } = open
  const away = open.side === 'A'
  return {
    startAt: open.startAt.toISOString(),
    endAt: open.endAt.toISOString(),
    placeId: open.placeId,
    // An away match keeps a venue typed by hand when the file names none (the opponent's name otherwise).
    venueName: away ? (fixture.venue ?? existing?.venueName ?? open.opponent).slice(0, TYPED_VENUE_MAX) : null,
    isAway: away,
    opponent: open.opponent,
    name: `${fixture.home} – ${fixture.away}`.slice(0, ACTIVITY_NAME_MAX),
    description: fixture.round,
  }
}

/**
 * Classifies the readable fixtures against the team's existing matches (REQ-FI02, DD-FI04, DD-FI09, DD-FI12). Rows
 * come back in `rowNo` order; `conflict` is never produced here: the caller turns a writable row into a conflict
 * after its opening-hours and `findConflicts` checks.
 */
export function classifyFixtures(fixtures: readonly Fixture[], context: ClassifyContext): ClassifiedFixture[] {
  const seen = new Set<string>()
  const prepared = [...fixtures].sort((a, b) => a.rowNo - b.rowNo).map((fixture) => prepare(fixture, context, seen))
  const fileKeys = new Set(prepared.flatMap((entry) => (entry.kind === 'done' ? (entry.row.key ?? []) : entry.key)))
  const keyed = new Map(context.existing.flatMap((match) => (match.key ? [[match.key, match] as const] : [])))
  // DD-FI12: the keyed match a row would move — only when it is the pairing's single keyed match elsewhere, planned,
  // untouched, and its own key is not in the file; claimed by one row only.
  const moveCandidate = (entry: Extract<Prepared, { kind: 'open' }>): ExistingMatch | null => {
    if (keyed.has(entry.key)) return null
    const pairing = pairingOf(entry.key)
    const others = context.existing.filter((match) => match.key && pairingOf(match.key) === pairing)
    if (others.length !== 1) return null
    const [match] = others
    if (match.status !== 'planned' || match.blocked || fileKeys.has(match.key as string)) return null
    return match
  }
  const moveClaims = new Map<string, number>()
  for (const entry of prepared) {
    const candidate = entry.kind === 'open' ? moveCandidate(entry) : null
    if (candidate) moveClaims.set(candidate.occurrenceId, (moveClaims.get(candidate.occurrenceId) ?? 0) + 1)
  }
  const adopted = new Set<string>()
  return prepared.map((entry): ClassifiedFixture => {
    if (entry.kind === 'done') return entry.row
    const { fixture, key } = entry
    const base = { rowNo: fixture.rowNo, fixture, key }
    const own = keyed.get(key)
    if (own) {
      const target = targetOf(entry, own)
      const changes = changesOf(own, target)
      // A done or cancelled match is never rewritten; an unchanged one needs nothing.
      if (own.status !== 'planned' || changes.length === 0) {
        return { ...base, classification: 'unchanged', existing: refOf(own) }
      }
      return { ...base, classification: 'updated', changes, existing: refOf(own), target }
    }
    const moved = moveCandidate(entry)
    if (moved && moveClaims.get(moved.occurrenceId) === 1) {
      const target = targetOf(entry, moved)
      return { ...base, classification: 'moved', changes: changesOf(moved, target), existing: refOf(moved), target }
    }
    const sameDay = context.existing.filter(
      (match) =>
        !match.key &&
        match.status === 'planned' &&
        !adopted.has(match.occurrenceId) &&
        calendarDateInZone(match.startAt, context.timeZone) === fixture.date,
    )
    const exact = sameDay.filter(
      (match) =>
        match.opponentName !== null &&
        normalizeTeamName(match.opponentName) === normalizeTeamName(entry.opponent) &&
        match.isAway === (entry.side === 'A'),
    )
    if (exact.length === 1) {
      const [match] = exact
      adopted.add(match.occurrenceId)
      const target = targetOf(entry, match)
      return { ...base, classification: 'adopted', changes: changesOf(match, target), existing: refOf(match), target }
    }
    const target = targetOf(entry, null)
    return {
      ...base,
      classification: 'new',
      target,
      ...(sameDay.length > 0 ? { possibleMatch: refOf(sameDay[0]) } : {}),
    }
  })
}

/**
 * Spec *Not in the file* (Q-FI06): the team's keyed, planned, future matches whose key no row produced and that no
 * `moved` row takes. Listed only; never cancelled.
 */
export function matchesNotInFile(
  rows: readonly ClassifiedFixture[],
  existing: readonly ExistingMatch[],
  now: Date,
): ExistingMatch[] {
  const keys = new Set(rows.flatMap((row) => row.key ?? []))
  const taken = new Set(rows.flatMap((row) => (row.existing ? [row.existing.occurrenceId] : [])))
  return existing
    .filter(
      (match) =>
        match.key !== null &&
        match.status === 'planned' &&
        match.startAt.getTime() >= now.getTime() &&
        !keys.has(match.key) &&
        !taken.has(match.occurrenceId),
    )
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
}

/**
 * The canonical text of a writable row (DD-FI07): its key, classification, target session and its `updated_at`, and
 * every value the commit writes. The service hashes it into the row's `stamp`.
 */
export function fixtureStampText(row: ClassifiedFixture): string {
  const target = row.target as FixtureTarget
  return JSON.stringify([
    row.rowNo,
    row.key ?? null,
    row.classification,
    row.existing?.occurrenceId ?? null,
    row.existing?.updatedAt ?? null,
    target.startAt,
    target.endAt,
    target.placeId,
    target.venueName,
    target.isAway,
    target.opponent,
    target.name,
    target.description,
  ])
}

/**
 * The text the `previewHash` is the SHA-256 of: one `rowNo:stamp` line per kept row, in `rowNo` order. Rows that are
 * not kept (or have no stamp) do not count, so a change to them never makes the preview stale.
 */
export function previewDigestText(
  rows: readonly { rowNo: number; stamp?: string | null }[],
  keep: readonly number[],
): string {
  const kept = new Set(keep)
  return rows
    .filter((row) => kept.has(row.rowNo) && row.stamp)
    .sort((a, b) => a.rowNo - b.rowNo)
    .map((row) => `${String(row.rowNo)}:${String(row.stamp)}`)
    .join('\n')
}

/** What stops the undo of an import (REQ-FI07, DD-FI13): a created match that was used, or a touched session that moved on. */
export type FixtureUndoBlocker =
  | { kind: 'attendance' | 'score' | 'completed'; activityId: string; occurrenceId: string }
  | { kind: 'not_planned'; activityId: string; occurrenceId: string }

/** A live session of a match the import created, with what the undo must not erase. */
export type CreatedMatchState = {
  activityId: string
  occurrenceId: string
  status: string
  scoreHome: number | null
  scoreAway: number | null
  /** A live attendance row with a declaration or an actual attendance. */
  hasAttendance: boolean
}

/** A session the import adopted, updated or moved, as it is now (null when it no longer exists). */
export type TouchedSessionState = {
  activityId: string
  occurrenceId: string
  status: string | null
}

/**
 * DD-FI13: the undo of an import deletes its created matches only while none has attendance or a declaration, a score
 * or a completed session, and restores the sessions it touched only while each is still a live `planned` session.
 * Returns every reason that blocks it; an empty list means the undo may run.
 */
export function fixtureUndoBlockers(
  created: readonly CreatedMatchState[],
  touched: readonly TouchedSessionState[],
): FixtureUndoBlocker[] {
  const blockers: FixtureUndoBlocker[] = []
  for (const session of created) {
    const ids = { activityId: session.activityId, occurrenceId: session.occurrenceId }
    if (session.hasAttendance) blockers.push({ kind: 'attendance', ...ids })
    if (session.scoreHome !== null || session.scoreAway !== null) blockers.push({ kind: 'score', ...ids })
    if (session.status === 'completed') blockers.push({ kind: 'completed', ...ids })
  }
  for (const session of touched) {
    if (session.status !== 'planned') {
      blockers.push({ kind: 'not_planned', activityId: session.activityId, occurrenceId: session.occurrenceId })
    }
  }
  return blockers
}
