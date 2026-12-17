// `activitiesAttendanceStats` (E51, D-068; spec `.ai/specs/2026-12-17-vereino-coach-attendance-statistics.md` phase 1,
// #1687): read-only attendance statistics computed on the fly from the attendance `activities` already keeps (DD-ST01)
// — a group's numbers for this month, last month and its season, its unsettled trainings, and its children sorted
// from the lowest with the fading flag. The counting rules are `lib/attendance-stats.ts`; this file keeps the scope,
// the club's time zone and the reads (phase 3, #1707, adds one person's own numbers per group: `personView`):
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
import { notFound as notFoundError } from '@open-mercato/shared/lib/crud/errors'
import { addCalendarDays, findActingRole, zonedInstant, type CalendarDate, type ScopeTarget } from '@vereino/core'
import { scopeContract } from '@/modules/foundation'
import type { GroupDirectoryEntry } from '../../groups/services/group-directory'
import { activitiesErrors } from '../api/errors'
import { Activity, Attendance, Occurrence } from '../data/entities'
import {
  UNSETTLED_LIST_LIMIT,
  countedEntries,
  groupStats,
  heldDuring,
  personGroupStats,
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
  findGroups,
  findPersons,
  membershipsOf,
  participantPeriodsOf,
  type ActivitiesScope,
} from './directory'
import { authorizeReportTeam } from './pzpn-export'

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

/** One group of a person's own view: the person's numbers only — no fading flag, no group numbers, no other person. */
export type PersonGroupAttendance = {
  groupId: string
  groupName: string
  sectionId: string
  thisMonth: PeriodBlock
  lastMonth: PeriodBlock
  season: PeriodBlock
  missedThisMonth: MissedSession[]
}

export type PersonAttendanceView = {
  person: { id: string }
  /** The active groups where the person was a participant during the group's season, by name. */
  groups: PersonGroupAttendance[]
}

export type ActivitiesAttendanceStats = {
  /** The numbers of one group the caller is already allowed to read. */
  groupView(
    scope: ActivitiesScope,
    group: GroupDirectoryEntry,
    options?: { now?: Date; em?: EntityManager },
  ): Promise<GroupAttendanceView>
  /** One person's own numbers per group (the guardian's and the member's view); the caller checked the grant. */
  personView(
    scope: ActivitiesScope,
    personId: string,
    options?: { now?: Date; em?: EntityManager },
  ): Promise<PersonAttendanceView>
}

/** The start of the person view's membership read: every membership up to today. */
const PAST: CalendarDate = '1900-01-01'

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

/**
 * Everything the counting needs for `groupIds`, read in the caller's club only; with `personId`, only that person's
 * periods and marks (the person view never reads another child's marks).
 */
async function readGroups(
  container: AwilixContainer,
  scope: ActivitiesScope,
  groupIds: readonly string[],
  now: Date,
  em: EntityManager,
  personId?: string,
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
  const periods = personId ? found.periods.filter((period) => period.personId === personId) : found.periods
  const reads: GroupReads = { timeZone, today, seasons, periods, sessions: [], marks: [] }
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
        ...(personId ? { personId } : {}),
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

export function createAttendanceStats(container: AwilixContainer): ActivitiesAttendanceStats {
  return {
    async groupView(scope, group, options = {}) {
      // Fail closed: a missing scope is never "every club".
      if (!scope.tenantId || !scope.organizationId) {
        throw new Error('[internal] activitiesAttendanceStats needs the caller club scope')
      }
      const own = { tenantId: scope.tenantId, organizationId: scope.organizationId }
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

    async personView(scope, personId, options = {}) {
      if (!scope.tenantId || !scope.organizationId) {
        throw new Error('[internal] activitiesAttendanceStats needs the caller club scope')
      }
      const own = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const em = options.em ?? container.resolve<EntityManager>('em').fork()
      const now = options.now ?? new Date()
      const { today } = await clubClock(container, own, now, em)
      // Every participant membership the person ever held up to today: a person holds few, and a group's season may
      // start before the default window.
      const memberships = await membershipsOf(container, own, [personId], { from: PAST, to: today }, em)
      const candidateIds = [
        ...new Set(
          memberships
            .filter((membership) => membership.personId === personId && membership.role === 'participant')
            .map((membership) => membership.groupId),
        ),
      ]
      const groups = [...(await findGroups(container, own, candidateIds, em)).values()].filter(
        (group) => group.isActive,
      )
      if (groups.length === 0) return { person: { id: personId }, groups: [] }
      const reads = await readGroups(
        container,
        own,
        groups.map((group) => group.id),
        now,
        em,
        personId,
      )
      const entries = countedEntries(reads.sessions, reads.marks, reads.periods, reads.timeZone)
      const items = groups.flatMap((group): PersonGroupAttendance[] => {
        const season = reads.seasons.get(group.id)
        if (!season || !heldDuring(reads.periods, group.id, personId, upToToday(season, reads.today))) return []
        return [
          {
            groupId: group.id,
            groupName: group.name,
            sectionId: group.sectionId,
            ...personGroupStats(group.id, personId, entries, season, reads.today),
          },
        ]
      })
      items.sort((a, b) => a.groupName.localeCompare(b.groupName) || a.groupId.localeCompare(b.groupId))
      return { person: { id: personId }, groups: items }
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

/**
 * `GET /api/activities/attendance-stats/persons/{personId}` (phase 3, #1707): the person's own numbers when the caller
 * is the person (`self` grant) or an active guardian of them (`guardian` grant); anyone else — another child's
 * guardian, a coach, the administrator without a grant, a person of another club or an unknown id — gets the 404 of an
 * unknown person (D-034). The feature `activities.attendance.declare` is checked by the route's metadata.
 */
export async function readPersonAttendance(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  personId: string,
): Promise<PersonAttendanceView> {
  const em = ctx.container.resolve<EntityManager>('em').fork()
  if (!(await findPersons(ctx.container, scope, [personId], em)).has(personId)) throw notFoundError('Not found')
  const grants = await scopeContract.resolve(ctx)
  const target: ScopeTarget = { id: personId, ...scope, personId }
  if (findActingRole(grants, ['self', 'guardian'], target) === null) throw notFoundError('Not found')
  return ctx.container
    .resolve<ActivitiesAttendanceStats>(ACTIVITIES_ATTENDANCE_STATS)
    .personView(scope, personId, { em })
}
