// The "Do SZSP" view of `/club/reports/pzpn` (SZSP copy view spec REQ-SZ02, REQ-SZ03, DD-SZ01, DD-SZ07, DD-SZ08;
// #1020): one school team's sessions of a period in SZSP's field order (type, subtype, date, start, end, place, topic)
// with the "planned in SZSP" mark, who set it and when, and whether the session changed since. Read with the grants of
// the PZPN exports (`authorizeReportTeam`): a team outside the caller's reach answers 404 `report_group_not_found`; a
// club without a certification level, or a team that is no team of a school section, answers 404 `szsp_not_enabled`.
//
// Phase 1 has no SZSP dictionary (Q-SZ01): the type rows show the session kind only, and the client offers no copy
// button for them. The topic is the outline topic (`trainingOutlineTopics`), else the series name — the CSV rule.
//
// Phase 3 (REQ-SZ07, REQ-SZ08, DD-SZ11, DD-SZ12; #1022) adds each session's players in SZSP's order and terms (the CSV
// attendance list and status rule, or the coordinator's override), the "copied to SZSP" mark with its fingerprint of
// the statuses, and the instant SZSP locks the attendance.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { calendarDateInZone, grantContaining, zonedInstant, type CalendarDate, type GrantKind } from '@vereino/core'
import { scopeContract } from '@/modules/foundation'
import { activitiesErrors } from '../api/errors'
import { Attendance, type Occurrence } from '../data/entities'
import { wallTimeInZone } from '../lib/activities-rules'
import {
  sortSzspPlayers,
  szspAttendanceLockAt,
  szspAttendanceLocked,
  szspEffectiveStatus,
  type SzspAttendanceStatus,
} from '../lib/szsp-attendance'
import {
  isSzspListPeriod,
  szspEntryInstant,
  szspPlanningDeadlineDay,
  szspPlanningDeadlineEndDay,
  szspPlanningPeriodOf,
  type SzspLevel,
} from '../lib/szsp'
import {
  szspCopiedChanged,
  szspCopiedFingerprint,
  szspPlannedChanged,
  szspPlannedFingerprint,
  type SzspPlannedFields,
} from '../lib/szsp-fingerprint'
import {
  clubPzpnSchool,
  findPersons,
  findPlaces,
  rosterOn,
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
  /** The players in SZSP's order and terms (phase 3, #1022); empty for a cancelled session. */
  attendance: SzspAttendanceItem[]
  /** The fingerprint of the statuses above; a "copied" tick sends it back (DD-SZ08). */
  copiedFingerprint: string
  copied: { at: string; by: { personId: string; name: string | null } | null } | null
  copiedChanged: boolean
  /** When SZSP locks the attendance (216 h or 72 h after the start, DD-SZ11) and whether it has. */
  lockAt: string
  locked: boolean
}

/** One player of a session in the view (REQ-SZ07). */
export type SzspAttendanceItem = {
  personId: string
  lastName: string
  firstName: string
  /** The SZSP status (override, else mapped); null while the player is not marked. */
  status: SzspAttendanceStatus | null
  overridden: boolean
  /** The attendance row's version for an override; null when the player has no row (not marked, no override). */
  attendanceUpdatedAt: string | null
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
  /** The caller may override a player's SZSP status (phase 3): `reports.view` and a coordinator or admin grant. */
  canOverride: boolean
}

/** Who may override a player's SZSP status (REQ-SZ07, Q-SZ02 default: not the coach). */
const OVERRIDE_KINDS: readonly GrantKind[] = ['coordinator', 'club_admin']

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
    ...new Set(
      sessions.flatMap((row) =>
        [row.szspPlannedByPersonId, row.szspCopiedByPersonId].filter((id): id is string => !!id),
      ),
    ),
  ]
  const players = await sessionPlayers(container, scope, sessions, school.timeZone, em)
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
  const now = new Date()
  const byOf = (personId: string | null | undefined) =>
    personId ? { personId, name: fullName(markers.get(personId)) } : null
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
      planned: session.szspPlannedAt ? { at: session.szspPlannedAt.toISOString(), by: byOf(markerId) } : null,
      plannedChanged: session.szspPlannedAt ? szspPlannedChanged(stored ?? '', fields) : false,
      ...copiedPart(session, players.get(session.id) ?? [], level, now, byOf),
    }
  })
}

type CopiedPart = Pick<
  SzspSessionItem,
  'attendance' | 'copiedFingerprint' | 'copied' | 'copiedChanged' | 'lockAt' | 'locked'
>

function copiedPart(
  session: Occurrence,
  attendance: SzspAttendanceItem[],
  level: SzspLevel,
  now: Date,
  byOf: (personId: string | null | undefined) => { personId: string; name: string | null } | null,
): CopiedPart {
  const entries = attendance.map((player) => ({ personId: player.personId, status: player.status }))
  const stored = session.szspCopiedFingerprint ?? ''
  return {
    attendance,
    copiedFingerprint: szspCopiedFingerprint(entries),
    copied: session.szspCopiedAt
      ? { at: session.szspCopiedAt.toISOString(), by: byOf(session.szspCopiedByPersonId) }
      : null,
    copiedChanged: session.szspCopiedAt ? szspCopiedChanged(stored, entries) : false,
    lockAt: szspAttendanceLockAt(level, session.startAt).toISOString(),
    locked: szspAttendanceLocked(level, session.startAt, now),
  }
}

/**
 * The players of each session not cancelled, in SZSP's order (REQ-SZ07): the group's participants on the session's
 * day and anyone with an attendance row — the list of the CSV attendance export — with the SZSP status of each.
 */
async function sessionPlayers(
  container: AwilixContainer,
  scope: ActivitiesScope,
  sessions: readonly Occurrence[],
  timeZone: string,
  em: EntityManager,
): Promise<Map<string, SzspAttendanceItem[]>> {
  const result = new Map<string, SzspAttendanceItem[]>()
  const held = sessions.filter((row) => row.status !== 'cancelled')
  if (held.length === 0) return result
  const rows = await em.find(Attendance, {
    ...scope,
    occurrenceId: { $in: held.map((row) => row.id) },
    deletedAt: null,
  })
  const rowsBySession = new Map<string, Map<string, Attendance>>()
  for (const row of rows) {
    const bySession = rowsBySession.get(row.occurrenceId) ?? new Map<string, Attendance>()
    bySession.set(row.personId, row)
    rowsBySession.set(row.occurrenceId, bySession)
  }
  const rosterKeys = new Map<string, { groupId: string; date: CalendarDate }>()
  for (const session of held) {
    const date = calendarDateInZone(session.startAt, timeZone)
    rosterKeys.set(`${session.groupId}|${date}`, { groupId: session.groupId, date })
  }
  const rosters = new Map(
    await Promise.all(
      [...rosterKeys].map(async ([key, { groupId, date }]) => {
        const roster = await rosterOn(container, scope, groupId, date, em)
        return [key, roster.filter((member) => member.role === 'participant').map((member) => member.personId)] as const
      }),
    ),
  )
  const listed = held.map((session) => {
    const key = `${session.groupId}|${calendarDateInZone(session.startAt, timeZone)}`
    return {
      session,
      personIds: [...new Set([...(rosters.get(key) ?? []), ...(rowsBySession.get(session.id)?.keys() ?? [])])],
    }
  })
  const persons = await findPersons(container, scope, [...new Set(listed.flatMap((entry) => entry.personIds))], em)
  for (const { session, personIds } of listed) {
    const players: SzspAttendanceItem[] = []
    for (const personId of personIds) {
      const person = persons.get(personId)
      // A person deleted since (the directory returns live persons only) is not listed, as in the CSV.
      if (!person) continue
      const row = rowsBySession.get(session.id)?.get(personId)
      const facts = row
        ? {
            actual: row.actual ?? null,
            declared: row.declared,
            declarationStatus: row.declarationStatus,
            declaredAt: row.declaredAt ?? null,
          }
        : undefined
      const effective = szspEffectiveStatus(row?.szspStatusOverride, facts, session.startAt)
      players.push({
        personId,
        lastName: person.lastName,
        firstName: person.firstName,
        ...effective,
        attendanceUpdatedAt: row ? row.updatedAt.toISOString() : null,
      })
    }
    result.set(session.id, sortSzspPlayers(players))
  }
  return result
}

/** One page of the view for a team and a period (`GET /api/activities/szsp/sessions`). */
export async function readSzspSessions(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  query: SzspSessionsQuery,
): Promise<SzspSessionsPage> {
  const { em, group, canView } = await authorizeReportTeam(ctx, scope, query.groupId, async () => {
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
  const target = { id: group.id, ...scope, groupId: group.id, sectionId: group.sectionId }
  const canOverride = canView && grantContaining(await scopeContract.resolve(ctx), OVERRIDE_KINDS, target) !== null
  return {
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    level,
    planningPeriod,
    planningDeadline: szspPlanningDeadlineDay(level, planningPeriod.from),
    canOverride,
  }
}
