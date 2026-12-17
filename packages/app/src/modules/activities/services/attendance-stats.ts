// `activitiesAttendanceStats` (E51, D-068; spec `.ai/specs/2026-12-17-vereino-coach-attendance-statistics.md` phase 1,
// #1687): read-only attendance statistics computed on the fly from the attendance `activities` already keeps (DD-ST01)
// — a group's numbers for this month, last month and its season, its unsettled trainings, and its children sorted
// from the lowest with the fading flag. The counting rules are `lib/attendance-stats.ts`; this file keeps the scope,
// the club's time zone and the reads:
// - `groups.directory.participantPeriodsOf`: the groups' participant periods and seasons (no cross-module join);
// - the group's live training activities, their sessions from the earliest day needed to today, and the coach's marks
//   on the settled ones (chunked, like `activitiesAttendanceSummary`);
// - `people` names of the listed children.
// Who may read a group is decided before (`readGroupAttendance` → `authorizeReportTeam`: `activities.reports.view` for
// the administrator and the section coordinator, `.view_own` for the group's coach; anything else answers the 404 of an
// unknown group, D-034). Nothing is written, cached or logged in the audit log (Q-ST11).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { addCalendarDays, grantContaining, zonedInstant, type CalendarDate } from '@vereino/core'
import type { GroupDirectoryEntry } from '../../groups/services/group-directory'
import { activitiesErrors } from '../api/errors'
import { Activity, Attendance, Occurrence } from '../data/entities'
import {
  ATTENDANCE_STATS_MAX_GROUPS,
  UNSETTLED_LIST_LIMIT,
  countedEntries,
  groupStats,
  groupSummaries,
  overviewOf,
  pageOf,
  sortGroupRows,
  unsettledCounts,
  readWindowStart,
  seasonOf,
  sortChildren,
  unsettledSessions,
  upToToday,
  type MissedSession,
  type PeriodBlock,
  type StatsMark,
  type StatsParticipantPeriod,
  type StatsRange,
  type StatsSeason,
  type StatsSession,
} from '../lib/attendance-stats'
import {
  clubClock,
  findPersons,
  findSections,
  listGroupsAmong,
  listGroupsInSections,
  listSectionsAmong,
  participantPeriodsOf,
  type ActivitiesScope,
} from './directory'
import { OWN_REPORT_KINDS, STAFF_REPORT_KINDS, authorizeReportTeam } from './pzpn-export'
import { REPORTS_VIEW_FEATURE, REPORTS_VIEW_OWN_FEATURE } from './coach-units'
import { foundationErrors, scopeContract } from '@/modules/foundation'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'

/** The DI token of the service. */
export const ACTIVITIES_ATTENDANCE_STATS = 'activitiesAttendanceStats'

export type UnsettledItem = { occurrenceId: string; groupId: string; groupName: string; startAt: string }

export type UnsettledList = { total: number; items: UnsettledItem[] }

export type ChildAttendance = {
  personId: string
  displayName: string
  thisMonth: PeriodBlock
  lastMonth: PeriodBlock
  season: PeriodBlock
  last4Weeks: PeriodBlock
  fading: boolean
  missedThisMonth: MissedSession[]
}

export type GroupAttendanceView = {
  group: { id: string; name: string; sectionId: string; season: StatsSeason }
  thisMonth: PeriodBlock
  lastMonth: PeriodBlock
  season: PeriodBlock
  unsettled: UnsettledList
  /** Sorted from the lowest season rate (Q-ST04); children without a rate last. */
  children: ChildAttendance[]
}

/** The coach's Start card (phase 2, #1706): this month and the seasons across their groups, and what to settle. */
export type AttendanceOverview = {
  groups: number
  thisMonth: PeriodBlock
  season: PeriodBlock
  unsettled: UnsettledList
}

/** A group's line in the staff list `/club/attendance` (phase 2, #1706). */
export type GroupListRow = {
  groupId: string
  groupName: string
  sectionId: string
  sectionName: string
  thisMonth: PeriodBlock
  season: PeriodBlock
  unsettledCount: number
}

export type GroupListView = {
  items: GroupListRow[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  /** The sections of the caller's groups (the section filter's options), by name. */
  sections: { id: string; name: string }[]
}

export type ActivitiesAttendanceStats = {
  /** The numbers of one group the caller is already allowed to read. */
  groupView(
    scope: ActivitiesScope,
    group: GroupDirectoryEntry,
    options?: { now?: Date; em?: EntityManager },
  ): Promise<GroupAttendanceView>
  /** The Start card across `groups` (the caller's coached groups), each counted in its own season. */
  overview(
    scope: ActivitiesScope,
    groups: readonly GroupDirectoryEntry[],
    options?: { now?: Date; em?: EntityManager },
  ): Promise<AttendanceOverview>
  /** This month, the season and the unsettled count of each of `groups` (one read for all of them). */
  groupSummaries(
    scope: ActivitiesScope,
    groups: readonly GroupDirectoryEntry[],
    options?: { now?: Date; em?: EntityManager },
  ): Promise<Map<string, Pick<GroupListRow, 'thisMonth' | 'season' | 'unsettledCount'>>>
}

/** Attendance rows are read for this many sessions at a time, so a long season never builds one huge `IN` list. */
const ATTENDANCE_CHUNK = 1000

type GroupReads = {
  timeZone: string
  today: CalendarDate
  seasons: Map<string, StatsSeason>
  periods: StatsParticipantPeriod[]
  sessions: StatsSession[]
  marks: StatsMark[]
}

/** Everything the counting needs for `groupIds`, read in the caller's club only. */
async function readGroups(
  container: AwilixContainer,
  scope: ActivitiesScope,
  groupIds: readonly string[],
  now: Date,
  em: EntityManager,
): Promise<GroupReads> {
  const { timeZone, today } = await clubClock(container, scope, now, em)
  const window = { from: readWindowStart([seasonOf(today, null)], today), to: today }
  let found = await participantPeriodsOf(container, scope, groupIds, window, em)
  const seasons = new Map<string, StatsSeason>()
  for (const [groupId, season] of found.seasons) {
    seasons.set(groupId, seasonOf(today, season ? { from: season.startsOn, to: season.endsOn } : null))
  }
  const from = readWindowStart([...seasons.values()], today)
  // A season that ended before this one started reaches further back than the default window: read its periods too.
  if (from < window.from) found = await participantPeriodsOf(container, scope, groupIds, { from, to: today }, em)
  const reads: GroupReads = { timeZone, today, seasons, periods: found.periods, sessions: [], marks: [] }
  const ids = [...seasons.keys()]
  if (ids.length === 0) return reads
  const trainings = await em.find(
    Activity,
    { ...scope, groupId: { $in: ids }, type: 'training', deletedAt: null },
    { fields: ['id'] },
  )
  if (trainings.length === 0) return reads
  const sessions = await em.find(
    Occurrence,
    {
      ...scope,
      groupId: { $in: ids },
      activityId: { $in: trainings.map((activity) => activity.id) },
      status: { $in: ['done', 'planned'] },
      deletedAt: null,
      // A moved session keeps its slot date: the period is read on the real start, in the club zone.
      startAt: {
        $gte: zonedInstant(from, '00:00', timeZone),
        $lt: zonedInstant(addCalendarDays(today, 1), '00:00', timeZone),
      },
    },
    { fields: ['id', 'groupId', 'status', 'startAt', 'endAt'] },
  )
  reads.sessions = sessions.map((session) => ({
    id: session.id,
    groupId: session.groupId,
    status: session.status,
    startAt: session.startAt,
    endAt: session.endAt,
  }))
  const settled = reads.sessions.filter((session) => session.status === 'done').map((session) => session.id)
  for (let index = 0; index < settled.length; index += ATTENDANCE_CHUNK) {
    const rows = await em.find(
      Attendance,
      {
        ...scope,
        occurrenceId: { $in: settled.slice(index, index + ATTENDANCE_CHUNK) },
        deletedAt: null,
        actual: { $ne: null },
      },
      { fields: ['occurrenceId', 'personId', 'actual', 'declared', 'declarationStatus', 'declaredAt'] },
    )
    for (const row of rows) {
      if (!row.actual) continue
      reads.marks.push({
        occurrenceId: row.occurrenceId,
        personId: row.personId,
        actual: row.actual,
        declared: row.declared,
        declarationStatus: row.declarationStatus,
        declaredAt: row.declaredAt ?? null,
      })
    }
  }
  return reads
}

function displayName(person: { firstName: string; lastName: string } | undefined): string {
  return person ? `${person.firstName} ${person.lastName}`.trim() : ''
}

/** Fail closed: a missing scope is never "every club". */
function ownScope(scope: ActivitiesScope): ActivitiesScope {
  if (!scope.tenantId || !scope.organizationId) {
    throw new Error('[internal] activitiesAttendanceStats needs the caller club scope')
  }
  return { tenantId: scope.tenantId, organizationId: scope.organizationId }
}

/** The summaries and the unsettled sessions of several groups, from one read of all of them. */
async function summariesOf(
  container: AwilixContainer,
  own: ActivitiesScope,
  groupIds: readonly string[],
  now: Date,
  em: EntityManager,
) {
  const reads = await readGroups(container, own, groupIds, now, em)
  const entries = countedEntries(reads.sessions, reads.marks, reads.periods, reads.timeZone)
  const summaries = groupSummaries(entries, reads.seasons, reads.today)
  const ranges = new Map<string, StatsRange>(
    [...reads.seasons].map(([groupId, season]) => [groupId, upToToday(season, reads.today)]),
  )
  const unsettled = unsettledSessions(reads.sessions, ranges, now, reads.timeZone)
  return { today: reads.today, summaries, unsettled }
}

export function createAttendanceStats(container: AwilixContainer): ActivitiesAttendanceStats {
  return {
    async overview(scope, groups, options = {}) {
      const own = ownScope(scope)
      const em = options.em ?? container.resolve<EntityManager>('em').fork()
      const now = options.now ?? new Date()
      const ids = groups.map((group) => group.id)
      const { today, summaries, unsettled } = await summariesOf(container, own, ids, now, em)
      const names = new Map(groups.map((group) => [group.id, group.name]))
      const pooled = overviewOf(summaries, today)
      return {
        groups: groups.length,
        thisMonth: pooled.thisMonth,
        season: pooled.season,
        unsettled: {
          total: unsettled.length,
          items: unsettled
            .slice(0, UNSETTLED_LIST_LIMIT)
            .map((item) => ({ ...item, groupName: names.get(item.groupId) ?? '' })),
        },
      }
    },

    async groupSummaries(scope, groups, options = {}) {
      const own = ownScope(scope)
      const em = options.em ?? container.resolve<EntityManager>('em').fork()
      const now = options.now ?? new Date()
      const { summaries, unsettled } = await summariesOf(
        container,
        own,
        groups.map((group) => group.id),
        now,
        em,
      )
      const counts = unsettledCounts(unsettled)
      const rows = new Map<string, Pick<GroupListRow, 'thisMonth' | 'season' | 'unsettledCount'>>()
      for (const [groupId, summary] of summaries) {
        rows.set(groupId, { ...summary, unsettledCount: counts.get(groupId) ?? 0 })
      }
      return rows
    },

    async groupView(scope, group, options = {}) {
      const own = ownScope(scope)
      const em = options.em ?? container.resolve<EntityManager>('em').fork()
      const now = options.now ?? new Date()
      const reads = await readGroups(container, own, [group.id], now, em)
      const season = reads.seasons.get(group.id) ?? seasonOf(reads.today, null)
      const entries = countedEntries(reads.sessions, reads.marks, reads.periods, reads.timeZone)
      const stats = groupStats(group.id, entries, reads.periods, season, reads.today)
      const persons = await findPersons(
        container,
        own,
        stats.children.map((child) => child.personId),
        em,
      )
      const children = sortChildren(
        stats.children.flatMap((child) => {
          const person = persons.get(child.personId)
          return person ? [{ ...child, displayName: displayName(person) }] : []
        }),
        'season',
      )
      const unsettledRanges = new Map<string, StatsRange>([[group.id, upToToday(season, reads.today)]])
      const unsettled = unsettledSessions(reads.sessions, unsettledRanges, now, reads.timeZone)
      return {
        group: { id: group.id, name: group.name, sectionId: group.sectionId, season },
        thisMonth: stats.thisMonth,
        lastMonth: stats.lastMonth,
        season: stats.season,
        unsettled: {
          total: unsettled.length,
          items: unsettled.slice(0, UNSETTLED_LIST_LIMIT).map((item) => ({ ...item, groupName: group.name })),
        },
        children,
      }
    },
  }
}

/**
 * `GET /api/activities/attendance-stats/groups/{groupId}`: the group's numbers when the caller may read them — the
 * club administrator and the section's coordinator with `activities.reports.view`, the group's coach with `.view_own`;
 * 403 `scope_denied` without either feature; the 404 `report_group_not_found` of an unknown group for a group outside
 * that reach, of another club or no longer active.
 */
export async function readGroupAttendance(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  groupId: string,
): Promise<GroupAttendanceView> {
  const { em, group } = await authorizeReportTeam(ctx, scope, groupId, async () => {})
  if (!group.isActive) return activitiesErrors.throw('report_group_not_found')
  return ctx.container.resolve<ActivitiesAttendanceStats>(ACTIVITIES_ATTENDANCE_STATS).groupView(scope, group, { em })
}

/** The caller's grants and whether they hold `activities.reports.view` (else `.view_own`); 403 without either. */
async function reportReach(ctx: CommandRuntimeContext, scope: ActivitiesScope) {
  const userId = ctx.auth?.sub
  if (!userId) return foundationErrors.throw('scope_denied')
  const rbac = ctx.container.resolve<RbacService>('rbacService')
  const canView = await rbac.userHasAllFeatures(userId, [REPORTS_VIEW_FEATURE], scope)
  if (!canView && !(await rbac.userHasAllFeatures(userId, [REPORTS_VIEW_OWN_FEATURE], scope))) {
    return foundationErrors.throw('scope_denied')
  }
  const grants = await scopeContract.resolve(ctx)
  return { canView, grants }
}

/**
 * `GET /api/activities/attendance-stats/overview` (phase 2, #1706): the Start card of the caller's coached groups (the
 * `coach` grant: active `coach` or `assistant` memberships of live, active groups). A caller who coaches nothing gets
 * `groups: 0` and empty numbers, so the card hides; more than 200 coached groups answer 422
 * `attendance_stats_too_many_groups`. The route requires `activities.reports.view_own`.
 */
export async function readAttendanceOverview(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
): Promise<AttendanceOverview> {
  const grants = await scopeContract.resolve(ctx)
  const coached = [...new Set(grants.flatMap((grant) => (grant.kind === 'coach' ? [...(grant.ids ?? [])] : [])))]
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const groups = await listGroupsAmong(ctx.container, scope, coached, em)
  if (groups.length > ATTENDANCE_STATS_MAX_GROUPS) return activitiesErrors.throw('attendance_stats_too_many_groups')
  return ctx.container.resolve<ActivitiesAttendanceStats>(ACTIVITIES_ATTENDANCE_STATS).overview(scope, groups, { em })
}

export type GroupListQuery = { sectionId?: string; page: number; pageSize: number }

/**
 * `GET /api/activities/attendance-stats/groups` (phase 2, #1706): the caller's groups with this month, the season and
 * the unsettled count, by section then name — every live, active group of the club for the administrator, of their
 * sections for a coordinator (`activities.reports.view`), and the groups a coach coaches (either feature), the same
 * reach as `GET groups/{groupId}`. `sectionId` narrows to one section; a section unknown, of another club or holding
 * none of the caller's groups answers the 404 `report_group_not_found` (D-034). More than 200 groups in reach answer
 * 422 `attendance_stats_too_many_groups` naming `sectionId`, so the administrator of a big club picks a section.
 */
export async function readGroupList(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  query: GroupListQuery,
): Promise<GroupListView> {
  const { canView, grants } = await reportReach(ctx, scope)
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const wholeClub = canView && grants.some((grant) => grant.kind === 'club_admin')
  const coordinated = canView
    ? grants.flatMap((grant) => (grant.kind === 'coordinator' ? [...(grant.ids ?? [])] : []))
    : []
  const coached = grants.flatMap((grant) => (grant.kind === 'coach' ? [...(grant.ids ?? [])] : []))
  const [inSections, ownGroups] = await Promise.all([
    wholeClub || coordinated.length > 0
      ? listGroupsInSections(ctx.container, scope, wholeClub ? null : coordinated, em)
      : Promise.resolve([]),
    listGroupsAmong(ctx.container, scope, coached, em),
  ])
  const kinds = canView ? STAFF_REPORT_KINDS : OWN_REPORT_KINDS
  const reach = new Map<string, GroupDirectoryEntry>()
  for (const group of [...inSections, ...ownGroups]) {
    if (grantContaining(grants, kinds, { id: group.id, ...scope, groupId: group.id, sectionId: group.sectionId })) {
      reach.set(group.id, group)
    }
  }
  const sections = await listSectionsAmong(ctx.container, scope, [...new Set([...reach.values()].map((group) => group.sectionId))], em)
  const sectionNames = new Map(sections.map((section) => [section.id, section.name]))
  let groups = [...reach.values()].filter((group) => sectionNames.has(group.sectionId))
  if (query.sectionId) {
    const sectionId = query.sectionId
    groups = groups.filter((group) => group.sectionId === sectionId)
    // A section of the caller's own (the whole club, or one they coordinate) may hold no group yet: an empty list.
    const ownSection =
      (wholeClub || coordinated.includes(sectionId)) &&
      (await findSections(ctx.container, scope, [sectionId], em)).has(sectionId)
    if (groups.length === 0 && !ownSection) return activitiesErrors.throw('report_group_not_found')
  }
  if (groups.length > ATTENDANCE_STATS_MAX_GROUPS) {
    // The sections come with the 422, so the page can offer the filter it asks for.
    return activitiesErrors.throw('attendance_stats_too_many_groups', {
      field: 'sectionId',
      sections: sections.map((section) => ({ id: section.id, name: section.name })),
    })
  }
  const rows = sortGroupRows(
    groups.map((group) => ({
      groupId: group.id,
      groupName: group.name,
      sectionId: group.sectionId,
      sectionName: sectionNames.get(group.sectionId) ?? '',
      group,
    })),
  )
  const page = pageOf(rows, query.page, query.pageSize)
  const numbers = await ctx.container
    .resolve<ActivitiesAttendanceStats>(ACTIVITIES_ATTENDANCE_STATS)
    .groupSummaries(
      scope,
      page.items.map((row) => row.group),
      { em },
    )
  return {
    ...page,
    items: page.items.flatMap(({ group, ...row }) => {
      const found = numbers.get(group.id)
      return found ? [{ ...row, ...found }] : []
    }),
    sections: sections.map((section) => ({ id: section.id, name: section.name })),
  }
}
