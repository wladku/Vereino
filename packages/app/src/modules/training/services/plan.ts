// The season plan of a team group and the coordinator overview (season plan and inspection pack spec phase 2: *Season
// plan week*, *Plan coverage*, *Coordinator overview*; #2027). Read-only, live data: the plan rows are this module's
// own; the sessions come from `activities.occurrenceFacts`, the groups and their seasons from `groups.directory`, the
// author setting and the club calendar from `clubCoreSettings`. A group is reached as for the inspection pack (a coach
// of it, a coordinator of its section, the club administrator) and must be a `team` (design choice 7); any other group
// answers 404 `group_not_in_scope`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { Scope } from '@vereino/core'
import { trainingErrors } from '../api/errors'
import { Outline, PlanWeek } from '../data/entities'
import { weekStartOf, type CoverageCounts, type CoverageOutline } from '../lib/coverage'
import { inspectionGroupFilter, reachesGroup } from '../lib/inspection'
import {
  addDays,
  canWritePlan,
  mondaysBetween,
  overviewGroupFilter,
  overviewMondays,
  planWindow,
  weekCoverage,
  type PlanAuthor,
} from '../lib/plan'
import {
  ageCategoryLabel,
  clubPlanAuthor,
  clubToday,
  groupSeasons,
  groupSessionsBetween,
  listGroups,
  type OccurrenceFact,
  type TrainingScope,
  sectionExists,
} from './directory'
import type { GroupDirectoryEntry } from '../../groups/services/group-directory'

/** A plan row as the plan shows it; `outline` null without a link or once the linked outline is deleted. */
export type PlanWeekView = {
  id: string
  theme: string
  goal: string
  note: string
  outline: { id: string; topic: string } | null
  updatedAt: string
}

export type PlanWeekRow = {
  /** The Monday and the Sunday of the week (club calendar). */
  weekStart: string
  weekEnd: string
  plan: PlanWeekView | null
  counts: CoverageCounts
}

export type PlanGroup = {
  id: string
  name: string
  sectionId: string
  /** The label of the group's age category (the "New outline for this week" prefill), null without one. */
  ageCategory: string | null
  season: { startsOn: string; endsOn: string } | null
}

export type SeasonPlan = {
  /** The team groups the caller reaches, by name (the group picker). */
  groups: { id: string; name: string }[]
  group: PlanGroup | null
  /** Who writes the plan in this club, and whether the caller may. */
  author: PlanAuthor
  canWrite: boolean
  from: string | null
  to: string | null
  /** The Monday of the current week in the club's time zone (#2035); null without a group. */
  currentWeekStart: string | null
  weeks: PlanWeekRow[]
}

export type PlanOverview = {
  /** The Mondays of the five weeks. */
  weeks: string[]
  groups: {
    id: string
    name: string
    sectionId: string
    weeks: { weekStart: string; planned: boolean; counts: CoverageCounts }[]
  }[]
}

const isTeam = (group: GroupDirectoryEntry) => group.kind === 'team'

/** The team groups the caller's grants reach, by name. */
async function reachableTeams(
  container: AwilixContainer,
  scope: TrainingScope,
  grants: Scope,
  em: EntityManager,
): Promise<GroupDirectoryEntry[]> {
  const filter = inspectionGroupFilter(grants)
  if (filter === undefined) return []
  const groups = await listGroups(container, scope, filter, em)
  return groups.filter((group) => isTeam(group) && reachesGroup(grants, group, scope))
}

/** The own copies (by session id) and the series outlines (by activity id) that may cover `facts`. */
async function coveringOutlines(
  em: EntityManager,
  scope: TrainingScope,
  facts: readonly OccurrenceFact[],
): Promise<{ bySession: Map<string, CoverageOutline>; bySeries: Map<string, CoverageOutline> }> {
  const sessionIds = facts.map((fact) => fact.id)
  const activityIds = [...new Set(facts.map((fact) => fact.activityId))]
  const [copies, series] = await Promise.all([
    sessionIds.length > 0
      ? em.find(
          Outline,
          { ...scope, occurrenceId: { $in: sessionIds }, deletedAt: null },
          { fields: ['id', 'topic', 'occurrenceId'] },
        )
      : Promise.resolve([]),
    activityIds.length > 0
      ? em.find(
          Outline,
          { ...scope, activityId: { $in: activityIds }, occurrenceId: null, deletedAt: null },
          { fields: ['id', 'topic', 'activityId'] },
        )
      : Promise.resolve([]),
  ])
  const outline = (row: { id: string; topic: string }): CoverageOutline => ({ id: row.id, topic: row.topic })
  return {
    bySession: new Map(copies.flatMap((row) => (row.occurrenceId ? [[row.occurrenceId, outline(row)] as const] : []))),
    bySeries: new Map(series.flatMap((row) => (row.activityId ? [[row.activityId, outline(row)] as const] : []))),
  }
}

/** The live plan rows of `groupIds` whose week starts within the window. */
function planRows(
  em: EntityManager,
  scope: TrainingScope,
  groupIds: readonly string[],
  window: { from: string; to: string },
) {
  return em.find(
    PlanWeek,
    { ...scope, groupId: { $in: [...groupIds] }, weekStart: { $gte: window.from, $lte: window.to }, deletedAt: null },
    { orderBy: { weekStart: 'asc', id: 'asc' } },
  )
}

/**
 * The plan for the caller (`grants`) in their club: `groupId` (else the first team they reach) over `from`/`to` (else
 * the group's season, else the current week and the next 11). Throws 404 `group_not_in_scope` for a group they do not
 * reach, a group that is not a team, an unknown one or one of another club; returns null for a window that runs
 * backwards or is wider than `PLAN_MAX_WEEKS` (the route answers 400).
 */
export async function readSeasonPlan(
  container: AwilixContainer,
  scope: TrainingScope,
  grants: Scope,
  query: { groupId?: string; from?: string; to?: string },
  now: Date = new Date(),
): Promise<SeasonPlan | null> {
  const em = container.resolve<EntityManager>('em').fork()
  const teams = await reachableTeams(container, scope, grants, em)
  const picked = query.groupId ? teams.find((group) => group.id === query.groupId) : teams[0]
  if (query.groupId && !picked) await trainingErrors.throw('group_not_in_scope')
  const author = await clubPlanAuthor(container, scope, em)
  const list = teams.map((group) => ({ id: group.id, name: group.name }))
  if (!picked)
    return {
      groups: list,
      group: null,
      author,
      canWrite: false,
      from: null,
      to: null,
      currentWeekStart: null,
      weeks: [],
    }

  const [seasons, ageCategory, today] = await Promise.all([
    groupSeasons(container, scope, [picked.id], em),
    ageCategoryLabel(container, scope, picked.ageCategoryEntryId, em),
    clubToday(container, scope, now),
  ])
  const season = seasons.get(picked.id) ?? null
  const window = planWindow({ from: query.from, to: query.to, today, season })
  if (!window) return null

  const facts = await groupSessionsBetween(container, scope, picked.id, window, em)
  const [{ bySession, bySeries }, rows] = await Promise.all([
    coveringOutlines(em, scope, facts),
    planRows(em, scope, [picked.id], window),
  ])
  const linkedIds = [...new Set(rows.flatMap((row) => (row.outlineId ? [row.outlineId] : [])))]
  const linked =
    linkedIds.length > 0
      ? await em.find(Outline, { ...scope, id: { $in: linkedIds }, deletedAt: null }, { fields: ['id', 'topic'] })
      : []
  const topics = new Map(linked.map((row) => [row.id, row.topic]))
  const byMonday = new Map(rows.map((row) => [row.weekStart, row]))
  const mondays = mondaysBetween(window.from, window.to)
  const counts = weekCoverage(mondays, facts, bySession, bySeries)
  const weeks = mondays.map((monday): PlanWeekRow => {
    const row = byMonday.get(monday)
    const topic = row?.outlineId ? topics.get(row.outlineId) : undefined
    return {
      weekStart: monday,
      weekEnd: addDays(monday, 6),
      plan: row
        ? {
            id: row.id,
            theme: row.theme,
            goal: row.goal,
            note: row.note,
            outline: row.outlineId && topic !== undefined ? { id: row.outlineId, topic } : null,
            updatedAt: row.updatedAt.toISOString(),
          }
        : null,
      counts: counts.get(monday) ?? { sessions: 0, covered: 0, missing: 0, cancelled: 0 },
    }
  })
  return {
    groups: list,
    group: {
      id: picked.id,
      name: picked.name,
      sectionId: picked.sectionId,
      ageCategory,
      season: season ? { startsOn: season.startsOn, endsOn: season.endsOn } : null,
    },
    author,
    canWrite: canWritePlan(grants, author, picked, scope),
    from: window.from,
    to: window.to,
    currentWeekStart: weekStartOf(today),
    weeks,
  }
}

/**
 * The coordinator overview: the team groups of the sections the caller coordinates (every team for the club
 * administrator; one section with `sectionId`), each with the current week and the next four, "planned" or not and
 * the outline coverage. A section the caller does not coordinate answers 404 `group_not_in_scope`; a caller who
 * coordinates nothing gets no groups.
 */
export async function readPlanOverview(
  container: AwilixContainer,
  scope: TrainingScope,
  grants: Scope,
  query: { sectionId?: string },
  now: Date = new Date(),
): Promise<PlanOverview> {
  const em = container.resolve<EntityManager>('em').fork()
  const mondays = overviewMondays(await clubToday(container, scope, now))
  const filter = overviewGroupFilter(grants, query.sectionId)
  if (filter === undefined) {
    if (query.sectionId) await trainingErrors.throw('group_not_in_scope')
    return { weeks: mondays, groups: [] }
  }
  // An administrator's `sectionId` names any section of the club; an unknown or another club's id answers like a
  // section out of reach, 404 (D-034).
  if (query.sectionId && !(await sectionExists(container, scope, query.sectionId, em))) {
    await trainingErrors.throw('group_not_in_scope')
  }
  const teams = (await listGroups(container, scope, filter, em)).filter(isTeam)
  const window = { from: mondays[0], to: addDays(mondays[mondays.length - 1], 6) }
  const factsByGroup = new Map<string, OccurrenceFact[]>()
  for (const group of teams) {
    factsByGroup.set(group.id, await groupSessionsBetween(container, scope, group.id, window, em))
  }
  const allFacts = [...factsByGroup.values()].flat()
  const [{ bySession, bySeries }, rows] = await Promise.all([
    coveringOutlines(em, scope, allFacts),
    teams.length > 0
      ? planRows(
          em,
          scope,
          teams.map((group) => group.id),
          window,
        )
      : Promise.resolve([] as PlanWeek[]),
  ])
  const planned = new Set(rows.map((row) => `${row.groupId}:${row.weekStart}`))
  return {
    weeks: mondays,
    groups: teams.map((group) => {
      const counts = weekCoverage(mondays, factsByGroup.get(group.id) ?? [], bySession, bySeries)
      return {
        id: group.id,
        name: group.name,
        sectionId: group.sectionId,
        weeks: mondays.map((monday) => ({
          weekStart: monday,
          planned: planned.has(`${group.id}:${monday}`),
          counts: counts.get(monday) ?? { sessions: 0, covered: 0, missing: 0, cancelled: 0 },
        })),
      }
    }),
  }
}
