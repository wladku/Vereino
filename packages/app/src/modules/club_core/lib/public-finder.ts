// The class finder of the public club page P-01 (#1448): "what can my child born in 2017 do here, and when?". The
// `finder` block (contributed by `enrolment.publicFinder`, `enrolment/services/public-finder.ts`) lists every public
// group of the club's public sections with the age rule the section's sign-up form applies on the same reference date
// (`groups.applicationTargets`, DD-J03/DD-J04), its schedule and fees when the club publishes them, and the sign-up
// path while the group takes applications. This file is pure and client-safe: the page parses `?rocznik=`, picks the
// year chips and the matching groups here, judging every birth date with `birthYearFit` of `@vereino/core` — the same
// `fitsRule` the form uses, so the finder and the form never disagree. The section tiles of the same page take their
// fact line (age span, training days, lowest fee; #1449) from this block too, so they need no request of their own.
import { birthYearFit, isCalendarDate, type BirthYearFit, type CalendarDate, type FitRule } from '@vereino/core'

/** The response key of the block on the club page. */
export const PUBLIC_FINDER_KEY = 'finder'

/** The query parameter that keeps the chosen birth year in the URL (a coach can send a ready link). */
export const BIRTH_YEAR_PARAM = 'rocznik'

/** The ages the chips cover on the reference date: a child of the sign-up form (BR-J2: 3–17), either side of the day. */
export const FINDER_CHILD_AGES = { min: 3, max: 17 } as const

export type PublicFinderFee = {
  amount: number
  currency: string
  period: 'monthly' | 'one_off' | 'per_occurrence' | 'course'
  /** A course fee's sessions and term (course fees spec REQ-CF05, #1489). */
  course?: { sessionCount: number; startsOn: CalendarDate; endsOn: CalendarDate }
}

export type PublicFinderSeries = { weekdays: string[]; startTime: string; endTime: string; place: string | null }

/** One public group as the finder lists it; nothing beyond what the section page already publishes. */
export type PublicFinderGroup = {
  id: string
  name: string
  kind: string
  sectionSlug: string
  ageFrom: number | null
  ageTo: number | null
  /** A team's age category label; null otherwise. */
  ageCategory: string | null
  /** The sign-up form's rule on `referenceDate`; null for a group without ages (it matches no year). */
  fitRule: FitRule | null
  /** Only while the club publishes the schedule; empty otherwise. */
  series: PublicFinderSeries[]
  /** Only while the club publishes its prices; empty otherwise. */
  fees: PublicFinderFee[]
  /** The section's sign-up form while the section and the group take applications (D-041); null otherwise. */
  signUpPath: string | null
}

export type PublicFinderBlock = {
  /** The day ages count on (the sign-up form's reference date, DD-J03). */
  referenceDate: CalendarDate
  groups: PublicFinderGroup[]
}

export type PublicFinderMatch = { group: PublicFinderGroup; fit: BirthYearFit }

/** The block as the page received it, or null for a missing or malformed one. */
export function finderBlockOf(value: unknown): PublicFinderBlock | null {
  if (!value || typeof value !== 'object') return null
  const block = value as Partial<PublicFinderBlock>
  if (!isCalendarDate(block.referenceDate) || !Array.isArray(block.groups) || block.groups.length === 0) return null
  return { referenceDate: block.referenceDate, groups: block.groups }
}

/** The birth year of `?rocznik=` (four digits, one value), else null. */
export function birthYearParam(searchParams: Record<string, string | string[] | undefined> | undefined): number | null {
  const value = searchParams?.[BIRTH_YEAR_PARAM]
  if (typeof value !== 'string' || !/^\d{4}$/.test(value)) return null
  const year = Number(value)
  return year >= 1900 ? year : null
}

/** The page's own URL with the chosen year (`/p/klub?rocznik=2017`). */
export function birthYearHref(clubPath: string, year: number): string {
  return `${clubPath}?${BIRTH_YEAR_PARAM}=${String(year)}`
}

/** The year of the block's reference date. */
function referenceYear(block: PublicFinderBlock): number {
  return Number(block.referenceDate.slice(0, 4))
}

/**
 * Whether `year` is the birth year of a child (`FINDER_CHILD_AGES` on the reference date, either side of the day). A
 * year outside them (`?rocznik=2030`, `1900`) gets no chip and no groups, only the empty state (#1482).
 */
export function isChildBirthYear(block: PublicFinderBlock, year: number): boolean {
  // A child born in Y is `year − Y` or `year − Y − 1` on the reference date.
  const reference = referenceYear(block)
  return year <= reference - FINDER_CHILD_AGES.min && year >= reference - FINDER_CHILD_AGES.max - 1
}

/**
 * The groups that take a child born in `year`, in the block's order, with how much of the year fits; none for a year
 * outside the ages of a child, so an open-ended group ("7+") does not answer `?rocznik=1900`.
 */
export function finderMatches(block: PublicFinderBlock, year: number): PublicFinderMatch[] {
  const matches: PublicFinderMatch[] = []
  if (!isChildBirthYear(block, year)) return matches
  for (const group of block.groups) {
    const fit = birthYearFit(year, block.referenceDate, group.fitRule)
    if (fit) matches.push({ group, fit })
  }
  return matches
}

/**
 * The chips: every birth year of a child (`FINDER_CHILD_AGES` on the reference date) that at least one group takes,
 * youngest first, plus `chosen` when a link names another child year no group takes (so the chosen chip is visible);
 * a chosen year outside the ages of a child gets no chip (#1482).
 */
export function finderYears(block: PublicFinderBlock, chosen: number | null = null): number[] {
  const year = referenceYear(block)
  const years: number[] = []
  for (let birthYear = year - FINDER_CHILD_AGES.min; birthYear >= year - FINDER_CHILD_AGES.max - 1; birthYear -= 1) {
    if (finderMatches(block, birthYear).length > 0) years.push(birthYear)
  }
  if (chosen !== null && isChildBirthYear(block, chosen) && !years.includes(chosen)) years.push(chosen)
  return years.sort((a, b) => b - a)
}

/**
 * The groups without ages (no `fitRule`): they match no birth year, so the finder lists them apart under "No age
 * limit" (#1482) instead of hiding them from a parent who uses it.
 */
export function agelessGroups(block: PublicFinderBlock): PublicFinderGroup[] {
  return block.groups.filter((group) => group.fitRule === null)
}

/** The fee the card shows "from": the lowest monthly fee, else the lowest of any period; null without fees. */
export function lowestFee(fees: readonly PublicFinderFee[]): { fee: PublicFinderFee; several: boolean } | null {
  if (fees.length === 0) return null
  const monthly = fees.filter((fee) => fee.period === 'monthly')
  const pool = monthly.length > 0 ? monthly : fees
  const fee = pool.reduce((lowest, item) => (item.amount < lowest.amount ? item : lowest))
  return { fee, several: fees.length > 1 }
}

/** Who a section takes across its public groups (#1449): birth years (teams with a "U" category) or ages. */
export type SectionAgeSpan =
  { kind: 'birth_years'; from: number | null; to: number } | { kind: 'age'; from: number | null; to: number | null }

/** The short facts of a section tile on P-01 (#1449); each is empty when the club does not publish its source. */
export type SectionTileFacts = {
  age: SectionAgeSpan | null
  /** RFC 5545 weekday codes of the regular schedule, Monday first. */
  weekdays: string[]
  fee: { fee: PublicFinderFee; several: boolean } | null
}

const WEEKDAY_ORDER = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']

/** The lowest bound of `values`, or null when any of them is open (null). */
function lowestBound(values: readonly (number | null)[]): number | null {
  return values.some((value) => value === null) ? null : Math.min(...(values as number[]))
}

/** The highest bound of `values`, or null when any of them is open (null). */
function highestBound(values: readonly (number | null)[]): number | null {
  return values.some((value) => value === null) ? null : Math.max(...(values as number[]))
}

/**
 * The span of the groups' age rules: birth years when every rule is one, ages when every rule is one; null without a
 * rule, for a section that mixes both (no one span would be true) and for ages open at both ends. A group without an
 * age rule takes no birth year in the finder either, so it does not widen the span.
 */
function ageSpan(groups: readonly PublicFinderGroup[]): SectionAgeSpan | null {
  const rules = groups.flatMap((group) => (group.fitRule ? [group.fitRule] : []))
  if (rules.length === 0) return null
  const years = rules.flatMap((rule) => (rule.kind === 'birth_years' ? [rule] : []))
  if (years.length === rules.length) {
    return {
      kind: 'birth_years',
      from: lowestBound(years.map((rule) => rule.from)),
      to: highestBound(years.map((rule) => rule.to)) as number,
    }
  }
  const ages = rules.flatMap((rule) => (rule.kind === 'age' ? [rule] : []))
  if (ages.length !== rules.length) return null
  const from = lowestBound(ages.map((rule) => rule.ageFrom))
  const to = highestBound(ages.map((rule) => rule.ageTo))
  return from === null && to === null ? null : { kind: 'age', from, to }
}

/**
 * The facts of `sectionSlug`'s tile from the club page's `finder` block (#1449): the age span of its public groups, the
 * weekdays of their regular schedule (present only while the club publishes it) and the lowest fee (only while the
 * club publishes prices; `lowestFee`). No block or no group of the section: no facts.
 */
export function sectionTileFacts(block: PublicFinderBlock | null, sectionSlug: string): SectionTileFacts {
  const groups = block?.groups.filter((group) => group.sectionSlug === sectionSlug) ?? []
  const days = new Set(groups.flatMap((group) => group.series.flatMap((series) => series.weekdays)))
  const rank = (day: string) => {
    const index = WEEKDAY_ORDER.indexOf(day)
    return index < 0 ? WEEKDAY_ORDER.length : index
  }
  return {
    age: ageSpan(groups),
    weekdays: [...days].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)),
    fee: lowestFee(groups.flatMap((group) => group.fees)),
  }
}
