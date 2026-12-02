// The "Do SZSP" view of `/club/reports/pzpn` (SZSP copy view spec REQ-SZ02, REQ-SZ03, DD-SZ01, DD-SZ07, DD-SZ08;
// #1020): one school team's sessions of a period in SZSP's field order (type, subtype, date, start, end, place, topic)
// with the "planned in SZSP" mark, who set it and when, and whether the session changed since. Read with the grants of
// the PZPN exports (`authorizeReportTeam`): a team outside the caller's reach answers 404 `report_group_not_found`; a
// club without a certification level, or a team that is no team of a school section, answers 404 `szsp_not_enabled`.
//
// Phase 2 (#1021, REQ-SZ05, REQ-SZ06): each session carries the effective SZSP type and subtype from the club's
// dictionary (the session's, else the series', else the kind's default), whether it counts for coach pay and the
// rejection warnings. The topic is the outline topic (`trainingOutlineTopics`), else the topic the type proposes, else
// the series name. New marks fingerprint the type and subtype too (`v2:`); a phase 1 mark stays compared on `v1`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { calendarDateInZone, zonedInstant, type CalendarDate } from '@vereino/core'
import { activitiesErrors } from '../api/errors'
import { Activity, Occurrence } from '../data/entities'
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
import {
  effectiveSzspSelection,
  szspBillable,
  szspIndex,
  szspWarnings,
  type SzspEntry,
  type SzspSelection,
  type SzspSource,
  type SzspWarning,
} from '../lib/szsp-dictionary'
import { szspDictionary } from './szsp-dictionary'
import {
  clubPzpnSchool,
  findGroups,
  findPersons,
  findPlaces,
  type ActivitiesScope,
  type ClubPzpnSchool,
} from './directory'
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
  /** The session kind (`training`, `match`, …). */
  kind: string
  /** The effective SZSP type and subtype codes and their labels (a code the dictionary lacks shows as the code). */
  type: string | null
  typeLabel: string | null
  subtype: string | null
  subtypeLabel: string | null
  /** Where the type comes from: the session, its series or the kind's default; null without any. */
  typeSource: SzspSource | null
  /** Whether the type counts for coach pay; null without a known type (Q-SZ04). */
  billable: boolean | null
  /** The rejection warnings (REQ-SZ06); never blocking. */
  warnings: SzspWarning[]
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
  const [activities, places, markers, topics, dictionary] = await Promise.all([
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
    szspDictionary(em, scope),
  ])
  const index = szspIndex(dictionary)
  const labelOf = (code: string | null) => (code ? (index.get(code)?.label ?? code) : null)
  const { level, timeZone } = school
  return sessions.map((session) => {
    const activity = activities.get(session.activityId)
    const date = calendarDateInZone(session.startAt, timeZone)
    const kind = activity?.type ?? 'other'
    const szsp = effectiveSzspSelection(index, {
      session: { type: session.szspEventType ?? null, subtype: session.szspEventSubtype ?? null },
      series: { type: activity?.szspEventType ?? null, subtype: activity?.szspEventSubtype ?? null },
      kind,
    })
    const typeLabel = labelOf(szsp.type)
    const subtypeLabel = labelOf(szsp.subtype)
    const fields: SzspPlannedFields = {
      date,
      start: wallTimeInZone(session.startAt, timeZone).slice(0, 5),
      end: wallTimeInZone(session.endAt, timeZone).slice(0, 5),
      place: (session.placeId ? places.get(session.placeId)?.name : null) ?? session.venueName ?? null,
      topic: topics.get(session.id) ?? szsp.proposedTopic ?? activity?.name ?? '',
      cancelled: session.status === 'cancelled',
      type: typeLabel ?? '',
      subtype: subtypeLabel ?? '',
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
      kind,
      type: szsp.type,
      typeLabel,
      subtype: szsp.subtype,
      subtypeLabel,
      typeSource: szsp.source,
      billable: szspBillable(index, szsp),
      warnings: szspWarnings(index, { ...szsp, kind, startAt: session.startAt, endAt: session.endAt }),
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

/**
 * The SZSP facts of one school session for its edit forms (REQ-SZ05, REQ-SZ06; #1021): the session's own pair, the
 * series' pair, the effective pair with its source, whether it counts for coach pay, the rejection warnings and the
 * club's dictionary to pick from. Null for a session that is no school session (a club without a certification level,
 * a group that is no team of a school section), so the forms show nothing.
 */
export type SessionSzsp = {
  kind: string
  session: SzspSelection
  series: SzspSelection
  type: string | null
  subtype: string | null
  typeSource: SzspSource | null
  billable: boolean | null
  warnings: SzspWarning[]
  dictionary: SzspEntry[]
}

export async function sessionSzsp(
  container: AwilixContainer,
  scope: ActivitiesScope,
  occurrenceId: string,
  em: EntityManager = container.resolve<EntityManager>('em').fork(),
): Promise<SessionSzsp | null> {
  const session = await em.findOne(Occurrence, { id: occurrenceId, ...scope, deletedAt: null })
  if (!session) return null
  const school = await clubPzpnSchool(container, scope, em)
  if (school.level === null) return null
  const group = (await findGroups(container, scope, [session.groupId], em)).get(session.groupId)
  if (!group || !isSchoolTeam(school, group)) return null
  const activity = await em.findOne(Activity, { id: session.activityId, ...scope })
  const dictionary = await szspDictionary(em, scope)
  const index = szspIndex(dictionary)
  const kind = activity?.type ?? 'other'
  const own = { type: session.szspEventType ?? null, subtype: session.szspEventSubtype ?? null }
  const series = { type: activity?.szspEventType ?? null, subtype: activity?.szspEventSubtype ?? null }
  const effective = effectiveSzspSelection(index, { session: own, series, kind })
  return {
    kind,
    session: own,
    series,
    type: effective.type,
    subtype: effective.subtype,
    typeSource: effective.source,
    billable: szspBillable(index, effective),
    warnings: szspWarnings(index, { ...effective, kind, startAt: session.startAt, endAt: session.endAt }),
    dictionary,
  }
}

/**
 * Whether the series' sessions are school sessions, with the club's dictionary, for the panel series form (#1021);
 * null otherwise.
 */
export async function seriesSzspDictionary(
  container: AwilixContainer,
  scope: ActivitiesScope,
  groupId: string,
  em: EntityManager = container.resolve<EntityManager>('em').fork(),
): Promise<SzspEntry[] | null> {
  const school = await clubPzpnSchool(container, scope, em)
  if (school.level === null) return null
  const group = (await findGroups(container, scope, [groupId], em)).get(groupId)
  if (!group || !isSchoolTeam(school, group)) return null
  return szspDictionary(em, scope)
}
