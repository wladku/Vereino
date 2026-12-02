// The "Do SZSP" view of `/club/reports/pzpn` (SZSP copy view spec REQ-SZ02, REQ-SZ03, DD-SZ01, DD-SZ07, DD-SZ08;
// #1020): one school team's sessions of a period in SZSP's field order (type, subtype, date, start, end, place, topic)
// with the "planned in SZSP" mark, who set it and when, and whether the session changed since. Read with the grants of
// the PZPN exports (`authorizeReportTeam`): a team outside the caller's reach answers 404 `report_group_not_found`; a
// club without a certification level, or a team that is no team of a school section, answers 404 `szsp_not_enabled`.
//
// Phase 1 has no SZSP dictionary (Q-SZ01): the type rows show the session kind only, and the client offers no copy
// button for them. The topic is the outline topic (`trainingOutlineTopics`), else the series name — the CSV rule.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { calendarDateInZone, zonedInstant, type CalendarDate } from '@vereino/core'
import { activitiesErrors } from '../api/errors'
import type { Occurrence } from '../data/entities'
import { wallTimeInZone } from '../lib/activities-rules'
import {
  isSzspListPeriod,
  szspEntryInstant,
  szspPlanningDeadlineDay,
  szspPlanningDeadlineEndDay,
  szspPlanningPeriodOf,
  type SzspLevel,
} from '../lib/szsp'
import { szspPlannedChanged, szspPlannedFingerprint, type SzspPlannedFields } from '../lib/szsp-fingerprint'
import { clubPzpnSchool, findPersons, findPlaces, type ActivitiesScope, type ClubPzpnSchool } from './directory'
import { authorizeReportTeam, fullName, outlineTopics, teamSessions } from './pzpn-export'
import { activityLabels } from './read'
import type { GroupDirectoryEntry } from '../../groups/services/group-directory'

export type SzspSessionsQuery = { groupId: string; from: string; to: string; page: number; pageSize: number }

export type SzspSessionItem = {
  occurrenceId: string
  date: CalendarDate
  start: string
  end: string
  place: string | null
  /** The session kind (`training`, `match`, …); phase 1 shows it instead of an SZSP type. */
  kind: string
  topic: string
  cancelled: boolean
  /** Created (or moved) into its period after the period's SZSP planning deadline. */
  lateForPlanning: boolean
  /** The fingerprint of the values above; a tick sends it back (DD-SZ08). */
  plannedFingerprint: string
  planned: { at: string; by: { personId: string; name: string | null } | null } | null
  plannedChanged: boolean
}

export type SzspSessionsPage = {
  items: SzspSessionItem[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  level: SzspLevel
  /** The planning period `from` falls in and the last day to plan it in SZSP. */
  planningPeriod: { from: CalendarDate; to: CalendarDate }
  planningDeadline: CalendarDate
}

/** Whether a group is a team of the club's certified school (DD-SZ02). */
export function isSchoolTeam(school: ClubPzpnSchool, group: Pick<GroupDirectoryEntry, 'kind' | 'sectionId'>): boolean {
  return school.level !== null && group.kind === 'team' && school.sectionIds.has(group.sectionId)
}

/** The view's values of sessions (shared by the list and the marks command), in the order given. */
export async function szspSessionItems(
  container: AwilixContainer,
  scope: ActivitiesScope,
  sessions: readonly Occurrence[],
  school: { level: SzspLevel; timeZone: string },
  em: EntityManager,
): Promise<SzspSessionItem[]> {
  if (sessions.length === 0) return []
  const placeIds = [...new Set(sessions.flatMap((row) => (row.placeId ? [row.placeId] : [])))]
  const markerIds = [
    ...new Set(sessions.flatMap((row) => (row.szspPlannedByPersonId ? [row.szspPlannedByPersonId] : []))),
  ]
  const [activities, places, markers, topics] = await Promise.all([
    activityLabels(
      container,
      scope,
      sessions.map((row) => row.activityId),
    ),
    findPlaces(container, scope, placeIds, em),
    findPersons(container, scope, markerIds, em),
    outlineTopics(
      container,
      scope,
      sessions.map((row) => row.id),
    ),
  ])
  const { level, timeZone } = school
  return sessions.map((session) => {
    const activity = activities.get(session.activityId)
    const date = calendarDateInZone(session.startAt, timeZone)
    const fields: SzspPlannedFields = {
      date,
      start: wallTimeInZone(session.startAt, timeZone).slice(0, 5),
      end: wallTimeInZone(session.endAt, timeZone).slice(0, 5),
      place: (session.placeId ? places.get(session.placeId)?.name : null) ?? session.venueName ?? null,
      topic: topics.get(session.id) ?? activity?.name ?? '',
      cancelled: session.status === 'cancelled',
    }
    const period = szspPlanningPeriodOf(level, date)
    const deadline = zonedInstant(szspPlanningDeadlineEndDay(level, period.from), '00:00', timeZone)
    const entered = szspEntryInstant({
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      moved: date !== session.occurrenceDate,
    })
    const markerId = session.szspPlannedByPersonId ?? null
    const stored = session.szspPlannedFingerprint ?? null
    return {
      occurrenceId: session.id,
      ...fields,
      kind: activity?.type ?? 'other',
      lateForPlanning: entered.getTime() >= deadline.getTime(),
      plannedFingerprint: szspPlannedFingerprint(fields),
      planned: session.szspPlannedAt
        ? {
            at: session.szspPlannedAt.toISOString(),
            by: markerId ? { personId: markerId, name: fullName(markers.get(markerId)) } : null,
          }
        : null,
      plannedChanged: session.szspPlannedAt ? szspPlannedChanged(stored ?? '', fields) : false,
    }
  })
}

/** One page of the view for a team and a period (`GET /api/activities/szsp/sessions`). */
export async function readSzspSessions(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  query: SzspSessionsQuery,
): Promise<SzspSessionsPage> {
  const { em, group } = await authorizeReportTeam(ctx, scope, query.groupId, async () => {
    if (!isSzspListPeriod(query.from, query.to)) await activitiesErrors.throw('szsp_period_invalid')
  })
  const school = await clubPzpnSchool(ctx.container, scope, em)
  const level = school.level
  if (level === null || !isSchoolTeam(school, group)) return activitiesErrors.throw('szsp_not_enabled')
  const sessions = await teamSessions(em, scope, group.id, query, school.timeZone)
  const total = sessions.length
  const start = (query.page - 1) * query.pageSize
  const shown = sessions.slice(start, start + query.pageSize)
  const items = await szspSessionItems(ctx.container, scope, shown, { level, timeZone: school.timeZone }, em)
  const planningPeriod = szspPlanningPeriodOf(level, query.from)
  return {
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    level,
    planningPeriod,
    planningDeadline: szspPlanningDeadlineDay(level, planningPeriod.from),
  }
}
