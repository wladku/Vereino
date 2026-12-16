// The monthly coach units report (club spec REQ-008, REQ-021, DD-14, glossary *Coach settlement*; README B-16; #96).
// Pure: the service reads the month's closed sessions, their substitution history and the coach contracts, and this
// file counts and prices them.
//
// A unit is one `training` session in status `done`, owed to whoever led it (DD-14, R04). The session's own coach is
// the coach it had before its first substitution entry (the current coach when it has none). Per coach and month:
// planned — own training sessions; handed over — own ones another coach led; taken over — others' ones this coach
// led; balance = planned − handed over + taken over (the units led); matches — `match` / `sparring` sessions led;
// away trips — sessions of an away-trip activity led.
//
// Minutes (coach substitutions spec REQ-CS07, DD-CS09, Q-CS05; phase 3, #1583): minutes led — the calendar length
// (`end_at − start_at`) of the sessions the row lists as led (`unit`, `taken_over`, `match`, `trip`); minutes taken
// over — of the `taken_over` training sessions. A second figure next to the units: rows, units and amounts unchanged.
//
// Amounts (R14), in grosz, in the club's model: `units_per_contract` — base + units × unit rate + matches × match rate
// + trips × trip rate; `fixed_base_adjusted` — base − handed over × session amount + taken over × session amount +
// trips × trip amount. Each counted session is priced by the coach contract in force on its own day, so a contract
// that ends mid-month prices the sessions up to its last day and the next one the rest; the monthly base is counted
// once, from the latest contract that overlaps the month. A coach without a contract in the month has no amount
// (`no_contract`); a counted session on a day no contract covers, or a pricing contract that lacks a rate of the
// model, leaves the amount empty too (`incomplete`).
import type { CalendarDate } from '@vereino/core'

export type CoachSettlementModel = 'units_per_contract' | 'fixed_base_adjusted'

export type CoachRates = Partial<
  Record<'baseMonthly' | 'unitRate' | 'matchRate' | 'travelRate' | 'sessionAmount' | 'tripAmount', number>
>

export type CoachContract = { id: string; validFrom: CalendarDate; validTo: CalendarDate | null; terms: CoachRates }

/** A closed session of the month as the report counts it. */
export type ReportSession = {
  id: string
  date: CalendarDate
  type: string
  isAway: boolean
  /** Who led it: the session's coach. */
  leaderPersonId: string | null
  /** The coach it had before its first substitution entry, else its coach. */
  ownPersonId: string | null
  /** Its calendar length in whole minutes (`end_at − start_at`). */
  minutes: number
}

/** Why a session is in a coach's list. */
export type CoachSessionRole = 'unit' | 'handed_over' | 'taken_over' | 'match' | 'trip'

export type CoachSessionEntry = {
  id: string
  date: CalendarDate
  type: string
  isAway: boolean
  role: CoachSessionRole
}

export type ContractState = 'ok' | 'no_contract' | 'incomplete'

export type CoachUnitsRow = {
  personId: string
  planned: number
  handedOver: number
  takenOver: number
  balance: number
  matches: number
  trips: number
  /** Minutes of the sessions the coach led (REQ-CS07). */
  minutesLed: number
  /** Minutes of the training sessions the coach took over from another coach. */
  minutesTakenOver: number
  sessions: CoachSessionEntry[]
  /** Grosz; null without a contract or with an incomplete one. */
  amount: number | null
  contractState: ContractState
}

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/

/** The first and last day of a `YYYY-MM` month, or null for anything else. */
export function monthRange(month: string): { from: CalendarDate; to: CalendarDate } | null {
  const match = MONTH_PATTERN.exec(month)
  if (!match) return null
  const year = Number(match[1])
  const monthNumber = Number(match[2])
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return { from: `${match[1]}-${match[2]}-01`, to: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, '0')}` }
}

/** The `YYYY-MM` month `delta` months from `month` (the report's previous / next month buttons). */
export function shiftMonth(month: string, delta: number): string {
  if (!monthRange(month)) return month
  const [year, monthNumber] = month.split('-').map(Number)
  const shifted = new Date(Date.UTC(year, monthNumber - 1 + delta, 1))
  return `${String(shifted.getUTCFullYear())}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`
}

/** The own coach of each session: the previous coach of its first substitution entry, else its current coach. */
export function ownCoachOf(
  current: string | null,
  firstEntry: { previousCoachPersonId: string | null } | undefined,
): string | null {
  return firstEntry ? firstEntry.previousCoachPersonId : current
}

const MATCH_TYPES: ReadonlySet<string> = new Set(['match', 'sparring'])

function emptyRow(personId: string): CoachUnitsRow {
  return {
    personId,
    planned: 0,
    handedOver: 0,
    takenOver: 0,
    balance: 0,
    matches: 0,
    trips: 0,
    minutesLed: 0,
    minutesTakenOver: 0,
    sessions: [],
    amount: null,
    contractState: 'no_contract',
  }
}

/** The rows per coach, counted from the month's `done` sessions; each row lists its sessions by date. */
export function countCoachUnits(sessions: readonly ReportSession[]): CoachUnitsRow[] {
  const rows = new Map<string, CoachUnitsRow>()
  const row = (personId: string) => {
    let found = rows.get(personId)
    if (!found) {
      found = emptyRow(personId)
      rows.set(personId, found)
    }
    return found
  }
  const ordered = [...sessions].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  for (const session of ordered) {
    const entry = (role: CoachSessionRole): CoachSessionEntry => ({
      id: session.id,
      date: session.date,
      type: session.type,
      isAway: session.isAway,
      role,
    })
    const leader = session.leaderPersonId
    const own = session.ownPersonId
    if (session.type === 'training') {
      if (own) row(own).planned += 1
      if (own && own !== leader) {
        row(own).handedOver += 1
        row(own).sessions.push(entry('handed_over'))
      }
      if (leader && leader !== own) {
        row(leader).takenOver += 1
        row(leader).minutesTakenOver += session.minutes
      }
      if (leader) {
        row(leader).sessions.push(entry(leader === own ? 'unit' : 'taken_over'))
        row(leader).minutesLed += session.minutes
      }
    } else if (leader && MATCH_TYPES.has(session.type)) {
      row(leader).matches += 1
      row(leader).minutesLed += session.minutes
      row(leader).sessions.push(entry('match'))
    } else if (leader && session.isAway) {
      row(leader).minutesLed += session.minutes
      row(leader).sessions.push(entry('trip'))
    }
    if (leader && session.isAway) row(leader).trips += 1
  }
  for (const found of rows.values()) found.balance = found.planned - found.handedOver + found.takenOver
  return [...rows.values()]
}

function contractOn(contracts: readonly CoachContract[], date: CalendarDate): CoachContract | null {
  return contracts.find((row) => row.validFrom <= date && (row.validTo === null || date <= row.validTo)) ?? null
}

/** What one counted session adds, as a rate name, in the model (the base is added once, apart). */
function sessionRates(
  entry: CoachSessionEntry,
  model: CoachSettlementModel,
): { rate: keyof CoachRates; sign: 1 | -1 }[] {
  const rates: { rate: keyof CoachRates; sign: 1 | -1 }[] = []
  if (model === 'units_per_contract') {
    if (entry.role === 'unit' || entry.role === 'taken_over') rates.push({ rate: 'unitRate', sign: 1 })
    if (entry.role === 'match') rates.push({ rate: 'matchRate', sign: 1 })
  } else {
    if (entry.role === 'handed_over') rates.push({ rate: 'sessionAmount', sign: -1 })
    if (entry.role === 'taken_over') rates.push({ rate: 'sessionAmount', sign: 1 })
  }
  // A trip is a session the coach led; a handed-over session was led by someone else.
  if (entry.isAway && entry.role !== 'handed_over') {
    rates.push({ rate: model === 'units_per_contract' ? 'travelRate' : 'tripAmount', sign: 1 })
  }
  return rates
}

/** The row's amount and contract state in the model (`contracts` oldest first, overlapping the month). */
export function priceCoachRow(
  row: CoachUnitsRow,
  contracts: readonly CoachContract[],
  model: CoachSettlementModel,
): Pick<CoachUnitsRow, 'amount' | 'contractState'> {
  const baseContract = contracts.at(-1)
  if (!baseContract) return { amount: null, contractState: 'no_contract' }
  const base = baseContract.terms.baseMonthly
  if (base === undefined) return { amount: null, contractState: 'incomplete' }
  let amount = base
  for (const entry of row.sessions) {
    const rates = sessionRates(entry, model)
    if (rates.length === 0) continue
    const contract = contractOn(contracts, entry.date)
    if (!contract) return { amount: null, contractState: 'incomplete' }
    for (const { rate, sign } of rates) {
      const value = contract.terms[rate]
      if (value === undefined) return { amount: null, contractState: 'incomplete' }
      amount += sign * value
    }
  }
  return { amount, contractState: 'ok' }
}

/** The whole minutes between two instants (a session's calendar length; never negative). */
export function sessionMinutes(startAt: Date, endAt: Date): number {
  return Math.max(0, Math.round((endAt.getTime() - startAt.getTime()) / 60_000))
}

/** Minutes as hours with one decimal, rounded half up (`75` → `1.3`, `90` → `1.5`), with the given decimal mark. */
export function minutesToHours(minutes: number, decimalMark: '.' | ',' = '.'): string {
  const tenths = Math.round(minutes / 6)
  const sign = tenths < 0 ? '-' : ''
  const absolute = Math.abs(tenths)
  return `${sign}${String(Math.floor(absolute / 10))}${decimalMark}${String(absolute % 10)}`
}

/**
 * Grosz as a plain decimal with two places (`199000` → `1990.00`), the CSV amount, with the given decimal mark — the
 * same mark as the hours columns (`1990,00` in a CSV that splits on `;`, #1606).
 */
export function groszToDecimal(grosz: number, decimalMark: '.' | ',' = '.'): string {
  const sign = grosz < 0 ? '-' : ''
  const absolute = Math.abs(grosz)
  return `${sign}${String(Math.floor(absolute / 100))}${decimalMark}${String(absolute % 100).padStart(2, '0')}`
}

/** A `YYYY-MM` month by name in the locale ("październik 2026", "October 2026"; #1606). */
export function monthLabel(month: string, locale: string): string {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, monthNumber - 1, 1)),
  )
}

/** The CSV field separator: `,` or — in a locale whose decimal separator is a comma (REQ-A06) — `;`. */
export type CsvSeparator = ',' | ';'

/** `;` for a locale that writes decimals with a comma (`pl`, `de`, …), so a spreadsheet splits the columns; else `,`. */
export function csvSeparatorFor(locale: string): CsvSeparator {
  const parts = new Intl.NumberFormat(locale).formatToParts(1.5)
  return parts.some((part) => part.type === 'decimal' && part.value === ',') ? ';' : ','
}

/** One CSV field, quoted when it holds the separator, a quote or a line break; a formula prefix is neutralized. */
export function csvField(value: string, separator: CsvSeparator): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return safe.includes(separator) || /["\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export type CsvRow = Pick<
  CoachUnitsRow,
  'planned' | 'handedOver' | 'takenOver' | 'balance' | 'matches' | 'trips' | 'minutesLed' | 'minutesTakenOver'
> & {
  coach: string
  amount: number | null
}

export type CoachUnitsCsvColumn =
  'coach' | 'planned' | 'given' | 'taken' | 'balance' | 'matches' | 'trips' | 'amount' | 'hours' | 'hoursTaken'

/** The CSV header texts per column. */
export type CoachUnitsCsvHeaders = Record<CoachUnitsCsvColumn, string>

/** The language-neutral headers (the CSV without a translator). */
export const COACH_UNITS_CSV_COLUMNS: CoachUnitsCsvHeaders = {
  coach: 'coach',
  planned: 'planned',
  given: 'given',
  taken: 'taken',
  balance: 'balance',
  matches: 'matches',
  trips: 'trips',
  amount: 'amount',
  hours: 'hours',
  hoursTaken: 'hours_taken',
}

/** Each CSV column's i18n key (the report's column header) and its English fallback. */
const CSV_HEADER_KEYS: Record<CoachUnitsCsvColumn, readonly [string, string]> = {
  coach: ['activities.reports.coachUnits.columns.coach', 'Coach'],
  planned: ['activities.reports.coachUnits.columns.planned', 'Planned'],
  given: ['activities.reports.coachUnits.columns.handedOver', 'Handed over'],
  taken: ['activities.reports.coachUnits.columns.takenOver', 'Taken over'],
  balance: ['activities.reports.coachUnits.columns.balance', 'Balance'],
  matches: ['activities.reports.coachUnits.columns.matches', 'Matches'],
  trips: ['activities.reports.coachUnits.columns.trips', 'Away trips'],
  amount: ['activities.reports.coachUnits.columns.amount', 'Amount'],
  hours: ['activities.reports.coachUnits.columns.hoursLed', 'Hours led'],
  hoursTaken: ['activities.reports.coachUnits.columns.hoursTakenOver', 'Hours as substitute'],
}

/** The CSV headers in the user's language: the report's own column headers (REQ-A06). */
export function coachUnitsCsvHeaders(translate: (key: string, fallback: string) => string): CoachUnitsCsvHeaders {
  const entries = Object.entries(CSV_HEADER_KEYS).map(([column, [key, fallback]]) => [column, translate(key, fallback)])
  return Object.fromEntries(entries) as CoachUnitsCsvHeaders
}

export type CoachUnitsCsvOptions = { headers?: CoachUnitsCsvHeaders; separator?: CsvSeparator }

/**
 * The report as CSV (AC: columns coach, planned, given, taken, balance, matches, trips and — for a holder of
 * `club_core.contracts.manage` — amount; an empty amount for a coach without a complete contract), then — appended
 * last, so the earlier columns keep their positions (REQ-CS07, #1583) — hours and hours_taken, in hours with one
 * decimal. CRLF line ends. The headers and the separator follow the user's locale (REQ-A06); the hours and the amount
 * take a decimal comma where the separator is `;` (a spreadsheet of that locale would read `1.5` as a date; #1606). Without options the
 * headers are the language-neutral column names and the separator is `,`.
 */
export function coachUnitsCsv(
  rows: readonly CsvRow[],
  withAmount: boolean,
  { headers = COACH_UNITS_CSV_COLUMNS, separator = ',' }: CoachUnitsCsvOptions = {},
): string {
  const header = [
    headers.coach,
    headers.planned,
    headers.given,
    headers.taken,
    headers.balance,
    headers.matches,
    headers.trips,
    ...(withAmount ? [headers.amount] : []),
    headers.hours,
    headers.hoursTaken,
  ].map((value) => csvField(value, separator))
  const decimalMark = separator === ';' ? ',' : '.'
  const lines = rows.map((row) =>
    [
      csvField(row.coach, separator),
      String(row.planned),
      String(row.handedOver),
      String(row.takenOver),
      String(row.balance),
      String(row.matches),
      String(row.trips),
      ...(withAmount ? [row.amount === null ? '' : groszToDecimal(row.amount, decimalMark)] : []),
      minutesToHours(row.minutesLed, decimalMark),
      minutesToHours(row.minutesTakenOver, decimalMark),
    ].join(separator),
  )
  return [header.join(separator), ...lines].join('\r\n') + '\r\n'
}
