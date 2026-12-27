// The season plan of a team group (season plan and inspection pack spec phase 2: *Season plan week*, *Plan coverage*,
// *Coordinator overview*, design choices 1, 4, 5 and 7; #2027). Pure: the input schemas, the weeks of a plan's window
// (Monday to Sunday, club-calendar days), who may write under the club setting `trainingPlanAuthor`, and the outline
// coverage of each week (the phase 1 rules of `lib/coverage.ts`: own copy, else the series outline; cancelled sessions
// count neither way).
import { z } from 'zod'
import { grantContaining, type GrantKind, type Scope } from '@vereino/core'
import {
  sessionCoverage,
  weekStartOf,
  type CoverageCounts,
  type CoverageOutline,
  type CoverageSession,
} from './coverage'

/** The field limits of a plan week (*Data Model* → `training_plan_weeks`). */
export const PLAN_LIMITS = {
  theme: { min: 3, max: 200 },
  goal: 1000,
  note: 1000,
} as const

/** Weeks a plan shows without a season (the current week and the next 11). */
export const PLAN_DEFAULT_WEEKS = 12
/** The widest window one plan read covers (a season is at most about a year). */
export const PLAN_MAX_WEEKS = 60
/** Weeks of the coordinator overview (the current week and the next four). */
export const OVERVIEW_WEEKS = 5

/** Who writes the plan under the club setting (`club_core` `TRAINING_PLAN_AUTHORS`). */
export type PlanAuthor = 'coach' | 'coordinator'

const DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

/** True for a real club-calendar day `YYYY-MM-DD` (no 31 February). */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

const calendarDate = z.string().refine(isCalendarDate, { message: 'Expected a calendar date YYYY-MM-DD' })
const theme = z.string().trim().min(PLAN_LIMITS.theme.min).max(PLAN_LIMITS.theme.max)
const goal = z.string().trim().max(PLAN_LIMITS.goal)
const note = z.string().trim().max(PLAN_LIMITS.note)

/** A new week (`training.plan.weeks.create`): any day of the week names it; the row keeps that week's Monday. */
export const planWeekCreateSchema = z
  .object({
    groupId: z.uuid(),
    weekStart: calendarDate.describe('Any day of the week; stored as its Monday (club calendar)'),
    theme,
    goal: goal.default(''),
    note: note.default(''),
    outlineId: z.uuid().nullable().default(null),
  })
  .strict()

/** A change of a week (`training.plan.weeks.update`): its texts and its outline; never its group or week. */
export const planWeekUpdateSchema = z
  .object({
    id: z.uuid(),
    theme: theme.optional(),
    goal: goal.optional(),
    note: note.optional(),
    outlineId: z.uuid().nullable().optional(),
  })
  .strict()

/** A removal of a week (`training.plan.weeks.delete`). */
export const planWeekDeleteSchema = z.object({ id: z.uuid() }).strict()

export type PlanWeekCreate = z.output<typeof planWeekCreateSchema>
export type PlanWeekUpdate = z.output<typeof planWeekUpdateSchema>

const DAY_MS = 86_400_000

function utcDay(date: string): number {
  const [year, month, day] = date.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

function dayString(time: number): string {
  return new Date(time).toISOString().slice(0, 10)
}

/** The day `days` after `date` (negative for earlier days). */
export function addDays(date: string, days: number): string {
  return dayString(utcDay(date) + days * DAY_MS)
}

/** The Mondays from the week of `from` to the week of `to`, both included (none when `to` is earlier). */
export function mondaysBetween(from: string, to: string): string[] {
  const first = weekStartOf(from)
  const last = weekStartOf(to)
  const mondays: string[] = []
  for (let monday = first; monday <= last; monday = addDays(monday, 7)) mondays.push(monday)
  return mondays
}

/** A plan's window: the Monday of its first week and the Sunday of its last. */
export type PlanWindow = { from: string; to: string }

/**
 * The window of a plan read (*Season plan week* → *Group without a season*, *Group with a season*): `from`/`to` when
 * given (a missing one is the current week, or 11 weeks after `from`), else the group's season, else the current week
 * and the next 11; widened to whole weeks. Null when `to` is before `from` or the window is wider than
 * `PLAN_MAX_WEEKS`.
 */
export function planWindow(input: {
  from?: string
  to?: string
  today: string
  season: { startsOn: string; endsOn: string } | null
}): PlanWindow | null {
  let from: string
  let to: string
  if (input.from !== undefined || input.to !== undefined) {
    from = weekStartOf(input.from ?? input.today)
    to = input.to ?? addDays(from, PLAN_DEFAULT_WEEKS * 7 - 1)
  } else if (input.season) {
    from = input.season.startsOn
    to = input.season.endsOn
  } else {
    from = weekStartOf(input.today)
    to = addDays(from, PLAN_DEFAULT_WEEKS * 7 - 1)
  }
  const mondays = mondaysBetween(from, to)
  if (mondays.length === 0 || mondays.length > PLAN_MAX_WEEKS) return null
  return { from: mondays[0], to: addDays(mondays[mondays.length - 1], 6) }
}

/**
 * The week a plan page opens at (#2035): the current week (its Monday, club calendar) when the window holds it below
 * the first card, else null and the page stays at the top (before or after the season, or a window that starts with
 * the current week, as without a season).
 */
export function openingWeek(
  weeks: readonly { weekStart: string }[],
  currentWeekStart: string | null | undefined,
): string | null {
  if (!currentWeekStart) return null
  const index = weeks.findIndex((week) => week.weekStart === currentWeekStart)
  return index > 0 ? currentWeekStart : null
}

/** The Mondays of the coordinator overview: the week of `today` and the next four. */
export function overviewMondays(today: string): string[] {
  const first = weekStartOf(today)
  return Array.from({ length: OVERVIEW_WEEKS }, (_, index) => addDays(first, index * 7))
}

/**
 * Who writes under the setting, least-privileged first (design choices 1 and 5): the group's coaches or its section's
 * coordinators, and the club administrator under either.
 */
export function planWriterKinds(author: PlanAuthor): readonly GrantKind[] {
  return author === 'coordinator' ? ['coordinator', 'club_admin'] : ['coach', 'club_admin']
}

/** The scope target of a group's plan: the group and its section, in its club. */
export function planTarget(
  group: { id: string; sectionId: string },
  club: { tenantId: string; organizationId: string },
) {
  return {
    id: group.id,
    tenantId: club.tenantId,
    organizationId: club.organizationId,
    groupId: group.id,
    sectionId: group.sectionId,
  }
}

/** Whether the caller's grants may write the group's plan under the setting. */
export function canWritePlan(
  scope: Scope,
  author: PlanAuthor,
  group: { id: string; sectionId: string },
  club: { tenantId: string; organizationId: string },
): boolean {
  return grantContaining(scope, planWriterKinds(author), planTarget(group, club)) !== null
}

/** A session as the week coverage reads it: the coverage fields and its club-calendar day. */
export type PlanSession = CoverageSession & { occurrenceDate: string }

/**
 * The outline coverage of each week (*Plan coverage*), keyed by Monday: every Monday asked for is present, a week
 * without sessions with all counts 0; a session outside the weeks is ignored.
 */
export function weekCoverage(
  mondays: readonly string[],
  sessions: readonly PlanSession[],
  bySession: ReadonlyMap<string, CoverageOutline>,
  bySeries: ReadonlyMap<string, CoverageOutline>,
): Map<string, CoverageCounts> {
  const buckets = new Map<string, PlanSession[]>(mondays.map((monday) => [monday, []]))
  for (const session of sessions) buckets.get(weekStartOf(session.occurrenceDate))?.push(session)
  return new Map(
    [...buckets].map(([monday, list]) => [monday, sessionCoverage(list, bySession, bySeries).counts] as const),
  )
}

/**
 * The group filter of the coordinator overview (*Coordinator overview*): every group for the club administrator
 * (null), the coordinated sections' groups (narrowed to `sectionId` when given), or undefined when the caller
 * coordinates nothing or names a section they do not coordinate.
 */
export function overviewGroupFilter(
  scope: Scope,
  sectionId?: string,
): { sectionIds: string[]; groupIds: string[] } | null | undefined {
  const admin = scope.some((grant) => grant.kind === 'club_admin')
  if (admin) return sectionId ? { sectionIds: [sectionId], groupIds: [] } : null
  const sections = [...new Set(scope.flatMap((grant) => (grant.kind === 'coordinator' ? (grant.ids ?? []) : [])))]
  const picked = sectionId ? sections.filter((id) => id === sectionId) : sections
  return picked.length > 0 ? { sectionIds: picked, groupIds: [] } : undefined
}
