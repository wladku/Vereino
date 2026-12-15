// The monthly coach summary (coach substitutions spec REQ-CS08, BR-CS7, J-CS04, Q-CS08; phase 3, #1583). Pure: the
// service reads the previous month's coach units report and the club's staff; this file decides whether a summary is
// due, who gets which version and what it counts.
//
// - Due: from the 2nd of a month (club time; the job runs daily at 07:00, Q-CS08) the previous calendar month is
//   summarised, once; a club whose run was missed on the 2nd catches up on the next run (the marker table decides
//   "once", `activities_coach_summary_runs`).
// - Audiences: the club administrators read the whole club; a coordinator who is not an administrator reads their
//   sections; coordinators of the same sections share one notice batch.
// - Counts: coaches (report rows), sessions led, minutes led, substitutions (training sessions taken over) and the
//   month's sessions still unsettled; each coach's own line counts their sessions led, minutes and substitutions.
// - Text (#1606): the platform renders a notice by plain `{name}` interpolation, so the variables are written in each
//   recipient's locale when the notice is sent — the month by name, the hours and counts as that locale writes numbers
//   ("6,9" / "6.9") — and the catalog texts label every count ("Sessions: 1") instead of inflecting a noun, which the
//   interpolation cannot do.
import type { CalendarDate } from '@vereino/core'
import type { CoachSessionRole } from './coach-units'
import { monthLabel, shiftMonth } from './coach-units'

/** The day of the month from which the previous month is summarised (Q-CS08: the 2nd, fixed for every club). */
export const COACH_SUMMARY_DAY = 2

/** The month a run on `today` (a club-zone date) summarises, or null before the summary day. */
export function coachSummaryMonth(today: CalendarDate): string | null {
  if (Number(today.slice(8, 10)) < COACH_SUMMARY_DAY) return null
  return shiftMonth(today.slice(0, 7), -1)
}

/** One report row as the summary counts it. */
export type SummaryRow = {
  personId: string
  takenOver: number
  minutesLed: number
  sessions: readonly { role: CoachSessionRole }[]
}

/** The sessions a row's coach led: every listed session but the ones they handed over. */
export function sessionsLed(row: SummaryRow): number {
  return row.sessions.filter((session) => session.role !== 'handed_over').length
}

export type MonthTotals = { coaches: number; sessions: number; minutes: number; substitutions: number }

/** The month's totals over the report rows of one reach. */
export function monthTotals(rows: readonly SummaryRow[]): MonthTotals {
  return rows.reduce<MonthTotals>(
    (totals, row) => ({
      coaches: totals.coaches + 1,
      sessions: totals.sessions + sessionsLed(row),
      minutes: totals.minutes + row.minutesLed,
      substitutions: totals.substitutions + row.takenOver,
    }),
    { coaches: 0, sessions: 0, minutes: 0, substitutions: 0 },
  )
}

/** Who reads which part of the club: `sectionIds` null — the whole club. */
export type SummaryAudience = { sectionIds: string[] | null; personIds: string[] }

/**
 * The audiences of the month notice: the administrators (whole club), then the coordinators who are not
 * administrators, grouped by their sections (sorted, so equal section sets share one batch). Person ids are unique and
 * sorted; an empty audience is left out.
 */
export function summaryAudiences(
  adminIds: readonly string[],
  coordinatorSections: ReadonlyMap<string, readonly string[]>,
): SummaryAudience[] {
  const admins = new Set(adminIds)
  const audiences: SummaryAudience[] = []
  if (admins.size > 0) audiences.push({ sectionIds: null, personIds: [...admins].sort() })
  const bySections = new Map<string, SummaryAudience>()
  for (const [personId, sections] of coordinatorSections) {
    if (admins.has(personId) || sections.length === 0) continue
    const sectionIds = [...new Set(sections)].sort()
    const key = sectionIds.join(',')
    const audience = bySections.get(key) ?? { sectionIds, personIds: [] }
    audience.personIds.push(personId)
    bySections.set(key, audience)
  }
  for (const key of [...bySections.keys()].sort()) {
    const audience = bySections.get(key) as SummaryAudience
    audiences.push({ sectionIds: audience.sectionIds, personIds: audience.personIds.sort() })
  }
  return audiences
}

/** The coordinators' sections by person, from the coordinators of each section. */
export function sectionsByCoordinator(
  coordinatorsBySection: ReadonlyMap<string, readonly string[]>,
): Map<string, string[]> {
  const sections = new Map<string, string[]>()
  for (const [sectionId, personIds] of coordinatorsBySection) {
    for (const personId of personIds) sections.set(personId, [...(sections.get(personId) ?? []), sectionId])
  }
  return sections
}

/** The notice's group key: one month notice and one own line per recipient and month. */
export function coachSummaryGroupKey(type: string, month: string): string {
  return `${type}:${month}`
}

/** The figures of one notice: the month's counts and minutes (`coaches` only in the month notice, not the own line). */
export type SummaryFigures = {
  month: string
  coaches?: number
  sessions: number
  minutes: number
  substitutions: number
  unsettled: number
}

/**
 * The notice's title and body variables in `locale` (#1606): the month by name ("październik 2026"), the minutes as
 * hours with one decimal rounded half up like the report's CSV (`minutesToHours`), and the counts, all as the locale
 * writes numbers ("6,9" in Polish, "6.9" in English).
 */
export function coachSummaryVariables(locale: string, figures: SummaryFigures): Record<string, string> {
  const count = new Intl.NumberFormat(locale)
  const hours = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  return {
    month: monthLabel(figures.month, locale),
    ...(figures.coaches === undefined ? {} : { coaches: count.format(figures.coaches) }),
    sessions: count.format(figures.sessions),
    hours: hours.format(Math.round(figures.minutes / 6) / 10),
    substitutions: count.format(figures.substitutions),
    unsettled: count.format(figures.unsettled),
  }
}

/** One recipient of a notice: the user and the locale their notice is written in. */
export type SummaryRecipient = { userId: string; locale: string }

/** The recipients' user ids by locale (locales and user ids sorted, each user once), one notice batch per locale. */
export function recipientsByLocale(recipients: readonly SummaryRecipient[]): Array<[string, string[]]> {
  const byLocale = new Map<string, Set<string>>()
  for (const { userId, locale } of recipients) byLocale.set(locale, (byLocale.get(locale) ?? new Set()).add(userId))
  return [...byLocale.keys()].sort().map((locale) => [locale, [...(byLocale.get(locale) as Set<string>)].sort()])
}
