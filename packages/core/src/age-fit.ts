// The age "fits" rule of a group (people life-cycle spec REQ-L15/REQ-L16, DD-L17, #601), shared by the roster's bulk
// move in `groups` and the section sign-up form (sign-up form spec DD-J04): a team whose age category has a PZPN "U"
// range fits by birth year in a reference year; any other group fits by age in completed years on a date within its
// `age_from`–`age_to`. Pure: time is a parameter, nothing reads the database.
import { ageOn } from '#src/account-policy'
import { isCalendarDate, type CalendarDate } from '#src/calendar-date'
import { addDays } from '#src/weekly-hours'

/**
 * The PZPN "U" range of an age category (REQ-L16, DD-L17; #384): a child belongs to "U{from}–U{to}" in a reference
 * year R when `R − birth year + 1` lies in the range. `uTo` null is open (Senior).
 */
export type AgeCategoryRange = { readonly uFrom: number; readonly uTo: number | null }

/**
 * The reference year of the birth-year rule (Q-L25, confirmed 2026-11-19): the calendar year in which the season
 * starts (2026/27 → 2026); without a season, the year of `fallbackDate` (the move date or today).
 */
export function referenceYear(seasonStartsOn: CalendarDate | null, fallbackDate: CalendarDate): number {
  return Number((seasonStartsOn ?? fallbackDate).slice(0, 4))
}

/** The birth years of a range in reference year R: `R − u_to + 1` … `R − u_from + 1`; `from` null when open. */
export type BirthYears = { readonly from: number | null; readonly to: number }

export function birthYearsOf(range: AgeCategoryRange, year: number): BirthYears {
  return { from: range.uTo === null ? null : year - range.uTo + 1, to: year - range.uFrom + 1 }
}

/** Whether a child born in `birthYear` belongs to the range in reference year R (DD-L17: by birth year, not by day). */
export function fitsAgeCategory(birthYear: number, range: AgeCategoryRange, year: number): boolean {
  const u = year - birthYear + 1
  return u >= range.uFrom && (range.uTo === null || u <= range.uTo)
}

/**
 * Whether a person's age in completed years on `date` lies within `ageFrom`–`ageTo` (either bound may be open). Null
 * when it cannot be told: the range is open on both sides, or there is no birth date.
 */
export function fitsAgeRange(
  birthDate: CalendarDate | null,
  date: CalendarDate,
  range: { ageFrom: number | null; ageTo: number | null },
): boolean | null {
  if (range.ageFrom === null && range.ageTo === null) return null
  if (!birthDate) return null
  const age = ageOn(birthDate, date)
  return (range.ageFrom === null || age >= range.ageFrom) && (range.ageTo === null || age <= range.ageTo)
}

/**
 * The rule a group applies (REQ-L15 with REQ-L16, AC-L16): `birth_years` for a team whose age category has a "U"
 * range (with the birth years for display), `age` for any other group with an age range.
 */
export type FitRule =
  | {
      kind: 'birth_years'
      uFrom: number
      uTo: number | null
      referenceYear: number
      from: number | null
      to: number
    }
  | { kind: 'age'; ageFrom: number | null; ageTo: number | null }

/** The rule of a group from its category range (if any) in reference year `year` and its ages; null for neither. */
export function fitRuleOf(
  category: AgeCategoryRange | null,
  year: number,
  ages: { ageFrom: number | null; ageTo: number | null },
): FitRule | null {
  if (category) {
    const { uFrom, uTo } = category
    return { kind: 'birth_years', uFrom, uTo, referenceYear: year, ...birthYearsOf(category, year) }
  }
  if (ages.ageFrom === null && ages.ageTo === null) return null
  return { kind: 'age', ageFrom: ages.ageFrom, ageTo: ages.ageTo }
}

/** Whether a person fits by `rule` on `date`; null without a rule or a birth date. */
export function fitsRule(birthDate: CalendarDate | null, date: CalendarDate, rule: FitRule | null): boolean | null {
  if (!rule || !birthDate) return null
  if (rule.kind === 'age') return fitsAgeRange(birthDate, date, rule)
  return fitsAgeCategory(Number(birthDate.slice(0, 4)), rule, rule.referenceYear)
}

/**
 * How the children born in `year` fit a group by `rule` on `date` (the public class finder, #1448): `all` of them, only
 * those born `until` a day (inclusive) or `from` a day, or none (null; also without a rule or for a year outside
 * 1–9999). A birth-year rule takes the whole year or none; an age rule can split the year at the day of the year of
 * `date`, because the children born up to that day are a year older on it. Every birth date is judged by `fitsRule`,
 * so the finder and the sign-up form's age check never disagree.
 */
export type BirthYearFit =
  | { readonly kind: 'all' }
  | { readonly kind: 'until'; readonly date: CalendarDate }
  | { readonly kind: 'from'; readonly date: CalendarDate }

export function birthYearFit(year: number, date: CalendarDate, rule: FitRule | null): BirthYearFit | null {
  if (!rule || !Number.isInteger(year) || year < 1 || year > 9999) return null
  const prefix = String(year).padStart(4, '0')
  const older = fitsRule(`${prefix}-01-01`, date, rule) === true
  const younger = fitsRule(`${prefix}-12-31`, date, rule) === true
  if (older && younger) return { kind: 'all' }
  if (!older && !younger) return null
  // The last birthday of the year that is reached by `date`'s day of the year (29 February in a common year: 28th).
  const candidate = `${prefix}-${date.slice(5)}`
  const lastOlder = isCalendarDate(candidate) ? candidate : `${prefix}-02-28`
  return older ? { kind: 'until', date: lastOlder } : { kind: 'from', date: addDays(lastOlder, 1) }
}

/**
 * The youngest age a group takes, as the public lists order groups youngest first (#1676), from the same inputs as
 * `fitRuleOf`: a "U" range of a team's age category counts first (a child of "U{from}" is `from − 1` at the end of the
 * reference year), else the group's own ages (an age range open below starts at 0). Null for a group with neither.
 */
export function youngestAge(
  category: AgeCategoryRange | null,
  ages: { ageFrom: number | null; ageTo: number | null },
): number | null {
  if (category) return category.uFrom - 1
  if (ages.ageFrom === null && ages.ageTo === null) return null
  return ages.ageFrom ?? 0
}

/** What `sortYoungestFirst` orders by. */
export type YoungestFirstKey = { readonly youngestAge: number | null; readonly name: string; readonly id: string }

/**
 * `items` youngest first (#1676): by `youngestAge` ascending, groups without an age after all others, then by name,
 * then by id, so the order never depends on the database. Returns a new array.
 */
export function sortYoungestFirst<T>(items: readonly T[], keyOf: (item: T) => YoungestFirstKey): T[] {
  const keyed = items.map((item) => ({ item, key: keyOf(item) }))
  keyed.sort((a, b) => compareYoungestFirst(a.key, b.key))
  return keyed.map((entry) => entry.item)
}

function compareYoungestFirst(a: YoungestFirstKey, b: YoungestFirstKey): number {
  if (a.youngestAge !== b.youngestAge) {
    if (a.youngestAge === null) return 1
    if (b.youngestAge === null) return -1
    return a.youngestAge - b.youngestAge
  }
  const byName = a.name.localeCompare(b.name)
  if (byName !== 0) return byName
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}
