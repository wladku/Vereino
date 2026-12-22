// The read side of absence notices (absence notices spec *Users, Permissions, and Scope*, *API* rows `GET`; D-059;
// phase 1, #1420): who may act on a person's notices, which sessions a notice covers, the list, the single read with
// the note (a staff read is logged, DD-AN06) and the preview of a notice before it is saved. The writes are the
// `activities.absence_notice.*` commands. Scope is the session's tenant and organization only; a person, group or
// notice of another club answers 404 like an unknown id (D-034).
import type { FilterQuery } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { notFound as notFoundError } from '@open-mercato/shared/lib/crud/errors'
import {
  addDays,
  calendarDateInZone,
  findActingRole,
  hasKind,
  zonedInstant,
  type ActingRole,
  type CalendarDate,
  type GrantKind,
  type Scope,
  type ScopeTarget,
} from '@vereino/core'
import { assertInScope, auditedRead, scopeContract } from '@/modules/foundation'
import { AbsenceNotice, Attendance, ContactAccessLog, Occurrence } from '../data/entities'
import {
  COORDINATOR_LOOKAHEAD_DAYS,
  compareForCoordinator,
  coveredSessions,
  isOpenNotice,
  noteReadReference,
  type AbsenceCategory,
  type AbsenceNoticeKind,
  type AbsenceNoticeStatus,
  type AbsenceReportedAs,
  type ParticipantPeriod,
} from '../lib/absence-notices'
import { clubClock, findGroups, findPersons, membershipsOf, rosterOn, type ActivitiesScope } from './directory'

/** Who acts on a person's notices, least-privileged first (spec *Users, Permissions, and Scope*). */
export const NOTICE_KINDS: readonly GrantKind[] = ['self', 'guardian', 'coach', 'coordinator', 'club_admin']

/** Staff kinds: a group's coach, its section's coordinator, the club administrator. */
const STAFF_KINDS: readonly GrantKind[] = ['coach', 'coordinator', 'club_admin']

export const ABSENCE_NOTICE_RESOURCE_KIND = 'activities.absence_notice'

/** The purpose of a staff read of a note in `activities_contact_access_log` (DD-AN06, Q-AN05). */
export const ABSENCE_NOTE_PURPOSE = 'absence_note'

/** The open end of a window of memberships (memberships are dated, this only bounds the query). */
export const FAR_FUTURE: CalendarDate = '9999-12-31'

export type NoticeWindow = { from: CalendarDate; to: CalendarDate }

/** Every membership of a person, whenever it was. */
const ALL_TIME: NoticeWindow = { from: '0001-01-01', to: FAR_FUTURE }

export function noticeWindow(notice: { startsOn: CalendarDate; endsOn?: CalendarDate | null }): NoticeWindow {
  return { from: notice.startsOn, to: notice.endsOn ?? FAR_FUTURE }
}

function notFound(): never {
  throw notFoundError('Not found')
}

/** The person's participant memberships overlapping the window. */
export async function participantPeriods(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  personId: string,
  window: NoticeWindow,
  em: EntityManager,
): Promise<ParticipantPeriod[]> {
  const periods = await membershipsOf(ctx.container, scope, [personId], window, em)
  return periods
    .filter((period) => period.personId === personId && period.role === 'participant')
    .map((period) => ({ groupId: period.groupId, validFrom: period.validFrom, validTo: period.validTo }))
}

/**
 * The scope targets a notice of `personId` is checked against: the person (self, guardian, administrator), then each
 * group the person is a participant of in the window with its section (the group's coach, the section's
 * coordinator).
 */
export async function noticeTargets(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  personId: string,
  window: NoticeWindow,
  em: EntityManager,
): Promise<ScopeTarget[]> {
  const person: ScopeTarget = { id: personId, ...scope, personId }
  const groupIds = [...new Set((await participantPeriods(ctx, scope, personId, window, em)).map((p) => p.groupId))]
  if (groupIds.length === 0) return [person]
  const groups = await findGroups(ctx.container, scope, groupIds, em)
  return [
    person,
    ...[...groups.values()].map((group): ScopeTarget => ({
      id: personId,
      ...scope,
      personId,
      groupId: group.id,
      sectionId: group.sectionId,
    })),
  ]
}

/** The first target an allowed grant contains, least-privileged kind first; the person target when none does. */
export function pickNoticeTarget(grants: Scope, targets: readonly ScopeTarget[]): ScopeTarget {
  for (const kind of NOTICE_KINDS) {
    const target = targets.find((candidate) => findActingRole(grants, [kind], candidate) !== null)
    if (target) return target
  }
  return targets[0]
}

/** The acting role of the caller on the person's notices (403 `scope_denied` when none). */
export async function noticeActingRole(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  grants: Scope,
  personId: string,
  window: NoticeWindow,
  em: EntityManager,
): Promise<ActingRole> {
  return (await noticeAccess(ctx, scope, grants, personId, window, em)).actingRole
}

/** The acting role with the target that granted it and the person's groups in the window (403 `scope_denied`). */
async function noticeAccess(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  grants: Scope,
  personId: string,
  window: NoticeWindow,
  em: EntityManager,
): Promise<{ actingRole: ActingRole; target: ScopeTarget; groupIds: string[] }> {
  const targets = await noticeTargets(ctx, scope, personId, window, em)
  const target = pickNoticeTarget(grants, targets)
  const groupIds = targets.flatMap((candidate) => (candidate.groupId ? [candidate.groupId] : []))
  return { actingRole: await assertInScope(grants, NOTICE_KINDS, target), target, groupIds }
}

export function isStaffRole(actingRole: ActingRole): boolean {
  return actingRole === 'coach' || actingRole === 'coordinator' || actingRole === 'club_admin'
}

export type NoticeSessionsInput = {
  personId: string
  kind: AbsenceNoticeKind
  occurrenceId: string | null
  startsOn: CalendarDate
  endsOn: CalendarDate | null
}

/** The club-zone date a session starts on (a moved session's new day; spec *Covered session*). */
export function sessionDate(occurrence: Pick<Occurrence, 'startAt'>, timeZone: string): CalendarDate {
  return calendarDateInZone(occurrence.startAt, timeZone)
}

/**
 * The sessions a notice covers now and the ones in its range that had already started (spec *Covered session*): by the
 * club-zone date each session starts on, so a session moved into the range is covered and one moved out is not. A
 * `session` notice covers its one session wherever it moved.
 */
export async function noticeSessions(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  notice: NoticeSessionsInput,
  now: Date,
): Promise<{ covered: Occurrence[]; skippedStarted: Occurrence[] }> {
  const { timeZone } = await clubClock(ctx.container, scope, now, em)
  const periods = await participantPeriods(ctx, scope, notice.personId, ALL_TIME, em)
  let sessions: Occurrence[] = []
  let range: { startsOn: CalendarDate; endsOn: CalendarDate | null } = notice
  if (notice.kind === 'session') {
    const one = notice.occurrenceId
      ? await em.findOne(Occurrence, { id: notice.occurrenceId, ...scope, deletedAt: null })
      : null
    sessions = one ? [one] : []
    if (one) range = { startsOn: sessionDate(one, timeZone), endsOn: sessionDate(one, timeZone) }
  } else {
    const groupIds = [...new Set(periods.map((period) => period.groupId))]
    if (groupIds.length > 0) {
      const from = zonedInstant(notice.startsOn, '00:00', timeZone)
      const to = notice.endsOn ? zonedInstant(addDays(notice.endsOn, 1), '00:00', timeZone) : null
      sessions = await em.find(Occurrence, {
        ...scope,
        groupId: { $in: groupIds },
        deletedAt: null,
        status: 'planned',
        startAt: to ? { $gte: from, $lt: to } : { $gte: from },
      })
    }
  }
  const candidates = sessions.map((row) => ({
    id: row.id,
    groupId: row.groupId,
    occurrenceDate: row.occurrenceDate,
    startDate: sessionDate(row, timeZone),
    startAt: row.startAt,
    status: row.status,
  }))
  const result = coveredSessions(candidates, periods, range, now)
  const byId = new Map(sessions.map((session) => [session.id, session]))
  return {
    covered: result.covered.map((id) => byId.get(id) as Occurrence),
    skippedStarted: result.skippedStarted.map((id) => byId.get(id) as Occurrence),
  }
}

// --- Views ---

export type AbsenceNoticeView = {
  id: string
  personId: string
  personName: string | null
  reportedAs: AbsenceReportedAs
  reportedByPersonId: string | null
  reportedByName: string | null
  kind: AbsenceNoticeKind
  occurrenceId: string | null
  startsOn: CalendarDate
  endsOn: CalendarDate | null
  expectedReturnOn: CalendarDate | null
  category: AbsenceCategory | null
  hasNote: boolean
  status: AbsenceNoticeStatus
  /** Active and not past its end, on the club's today. */
  open: boolean
  /** Planned sessions of the next 14 days whose "no" the notice holds (the coordinator's list, J-AN03; #1421). */
  upcomingSessions: number
  closedAt: string | null
  createdAt: string
  updatedAt: string
}

export type AbsenceNoticeDetail = AbsenceNoticeView & { note: string | null; closeReason: string | null }

function fullName(person: { firstName: string; lastName: string } | undefined): string | null {
  return person ? `${person.firstName} ${person.lastName}`.trim() : null
}

export function absenceNoticeView(
  row: AbsenceNotice,
  names: Map<string, { firstName: string; lastName: string }>,
  today: CalendarDate,
  upcomingSessions = 0,
): AbsenceNoticeView {
  return {
    id: row.id,
    personId: row.personId,
    personName: fullName(names.get(row.personId)),
    reportedAs: row.reportedAs,
    reportedByPersonId: row.reportedByPersonId ?? null,
    reportedByName: row.reportedByPersonId ? fullName(names.get(row.reportedByPersonId)) : null,
    kind: row.kind,
    occurrenceId: row.occurrenceId ?? null,
    startsOn: row.startsOn,
    endsOn: row.endsOn ?? null,
    expectedReturnOn: row.expectedReturnOn ?? null,
    category: row.category ?? null,
    hasNote: typeof row.note === 'string' && row.note.length > 0,
    status: row.status,
    open: isOpenNotice({ status: row.status, endsOn: row.endsOn ?? null }, today),
    upcomingSessions,
    closedAt: row.closedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

async function namesOf(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  rows: readonly AbsenceNotice[],
  em: EntityManager,
) {
  const ids = new Set<string>()
  for (const row of rows) {
    ids.add(row.personId)
    if (row.reportedByPersonId) ids.add(row.reportedByPersonId)
  }
  return findPersons(ctx.container, scope, [...ids], em)
}

// --- List ---

/** A filter no row matches (`id IS NULL`; an empty `$in` is a SQL syntax error, see `scopeWhere`). */
const MATCH_NONE = { id: { $exists: false } }

export type AbsenceNoticeListQuery = {
  personId?: string
  groupId?: string
  open?: 'true' | 'false'
  family?: 'true' | 'false'
  page: number
  pageSize: number
}

export type AbsenceNoticePage = {
  items: AbsenceNoticeView[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

/**
 * How many planned sessions of the next 14 days each notice holds the "no" of (J-AN03; #1421): the attendance rows
 * linked to the notices, of sessions starting after `now` and within the window.
 */
export async function upcomingSessionCounts(
  em: EntityManager,
  scope: ActivitiesScope,
  noticeIds: readonly string[],
  now: Date,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  if (noticeIds.length === 0) return counts
  const rows = await em.find(
    Attendance,
    { ...scope, absenceNoticeId: { $in: [...noticeIds] }, deletedAt: null },
    { fields: ['occurrenceId', 'absenceNoticeId'] },
  )
  if (rows.length === 0) return counts
  const until = new Date(now.getTime() + COORDINATOR_LOOKAHEAD_DAYS * 24 * 60 * 60 * 1000)
  const sessions = await em.find(
    Occurrence,
    {
      ...scope,
      id: { $in: [...new Set(rows.map((row) => row.occurrenceId))] },
      deletedAt: null,
      status: 'planned',
      startAt: { $gt: now, $lte: until },
    },
    { fields: ['id'] },
  )
  const upcoming = new Set(sessions.map((session) => session.id))
  for (const row of rows) {
    if (!row.absenceNoticeId || !upcoming.has(row.occurrenceId)) continue
    counts.set(row.absenceNoticeId, (counts.get(row.absenceNoticeId) ?? 0) + 1)
  }
  return counts
}

/**
 * One person's notices (the person, a guardian, staff of one of the person's groups), a group's (its coach, the
 * section's coordinator, the administrator: the notices of today's participants), or every notice the caller may see
 * (own, wards'; all for the administrator; `family=true` keeps the own and the wards' for the administrator too — the
 * Today card). `open=true` keeps the open notices only; a group's open notices come in the coordinator's order,
 * injuries first (REQ-AN07; #1421). Never the note.
 */
export async function listAbsenceNotices(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  query: AbsenceNoticeListQuery,
  now: Date = new Date(),
): Promise<AbsenceNoticePage> {
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const grants = await scopeContract.resolve(ctx)
  const { today } = await clubClock(ctx.container, scope, now, em)
  let personFilter: Record<string, unknown> = {}
  if (query.personId) {
    if (!(await findPersons(ctx.container, scope, [query.personId], em)).has(query.personId)) notFound()
    await noticeActingRole(ctx, scope, grants, query.personId, { from: today, to: FAR_FUTURE }, em)
    personFilter = { personId: query.personId }
  }
  if (query.groupId) {
    const group = (await findGroups(ctx.container, scope, [query.groupId], em)).get(query.groupId)
    if (!group) notFound()
    await assertInScope(grants, STAFF_KINDS, { id: group.id, ...scope, groupId: group.id, sectionId: group.sectionId })
    const roster = await rosterOn(ctx.container, scope, group.id, today, em)
    const ids = roster.filter((member) => member.role === 'participant').map((member) => member.personId)
    const allowed = query.personId ? ids.filter((id) => id === query.personId) : ids
    personFilter = allowed.length > 0 ? { personId: { $in: allowed } } : MATCH_NONE
  }
  if (!query.personId && !query.groupId && (query.family === 'true' || !hasKind(grants, 'club_admin'))) {
    const own = grants
      .filter((grant) => grant.kind === 'self' || grant.kind === 'guardian')
      .flatMap((grant) => grant.ids ?? [])
    personFilter = own.length > 0 ? { personId: { $in: [...new Set(own)] } } : MATCH_NONE
  }
  const where: FilterQuery<AbsenceNotice> = {
    ...scope,
    deletedAt: null,
    ...personFilter,
    ...(query.open === 'true' ? { status: 'active', $or: [{ endsOn: null }, { endsOn: { $gte: today } }] } : {}),
  }
  const offset = (query.page - 1) * query.pageSize
  let rows: AbsenceNotice[]
  let total: number
  if (query.groupId && query.open === 'true') {
    // A group's open notices: bounded by its roster, ordered in memory (the category order is no column order).
    const all = (await em.find(AbsenceNotice, where)).sort((a, b) =>
      compareForCoordinator(
        { category: a.category ?? null, startsOn: a.startsOn, id: a.id },
        { category: b.category ?? null, startsOn: b.startsOn, id: b.id },
      ),
    )
    rows = all.slice(offset, offset + query.pageSize)
    total = all.length
  } else {
    ;[rows, total] = await em.findAndCount(AbsenceNotice, where, {
      orderBy: { startsOn: 'desc', createdAt: 'desc', id: 'asc' },
      limit: query.pageSize,
      offset,
    })
  }
  const names = await namesOf(ctx, scope, rows, em)
  const upcoming = await upcomingSessionCounts(
    em,
    scope,
    rows.filter((row) => row.status === 'active').map((row) => row.id),
    now,
  )
  return {
    items: rows.map((row) => absenceNoticeView(row, names, today, upcoming.get(row.id) ?? 0)),
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  }
}

// --- Read one ---

/**
 * One notice with its note, for the person, a guardian or staff of one of the person's groups in the notice's range.
 * A staff read of a note is logged first (`activities_contact_access_log`, purpose `absence_note`, against the session
 * or group `noteReadReference` picks, never the notice id; #1873), and the read never runs without its log row.
 */
export async function readAbsenceNotice(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  id: string,
  occurrenceId: string | null,
  now: Date = new Date(),
): Promise<AbsenceNoticeDetail> {
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const row = await em.findOne(AbsenceNotice, { id, ...scope, deletedAt: null })
  if (!row) notFound()
  const grants = await scopeContract.resolve(ctx)
  const access = await noticeAccess(ctx, scope, grants, row.personId, noticeWindow(row), em)
  const { actingRole } = access
  const { today } = await clubClock(ctx.container, scope, now, em)
  const names = await namesOf(ctx, scope, [row], em)
  const upcoming =
    row.status === 'active' ? await upcomingSessionCounts(em, scope, [row.id], now) : new Map<string, number>()
  const view = absenceNoticeView(row, names, today, upcoming.get(row.id) ?? 0)
  const read = () => Promise.resolve({ note: row.note ?? null, closeReason: row.closeReason ?? null })
  if (!(isStaffRole(actingRole) && view.hasNote)) return { ...view, ...(await read()) }
  const reference = noteReadReference({
    readOccurrenceId: occurrenceId,
    noticeOccurrenceId: row.occurrenceId ?? null,
    grantGroupId: access.target.groupId ?? null,
    groupIds:
      access.groupIds.length > 0
        ? [...access.groupIds].sort()
        : [...new Set((await participantPeriods(ctx, scope, row.personId, ALL_TIME, em)).map((p) => p.groupId))].sort(),
  })
  // No session and no group of the person ever: the read has nothing to be logged against, so the note stays unread.
  if (!reference) return { ...view, note: null, closeReason: row.closeReason ?? null }
  const texts = await auditedRead(
    ctx,
    {
      log: ContactAccessLog,
      scope,
      actingRole,
      resourceKind: ABSENCE_NOTICE_RESOURCE_KIND,
      resourceIds: [row.id],
      purpose: ABSENCE_NOTE_PURPOSE,
      fields: ['note'],
      extra: reference,
    },
    read,
  )
  return { ...view, ...texts }
}

// --- Preview ---

export type AbsenceNoticePreview = {
  startsOn: CalendarDate
  endsOn: CalendarDate | null
  sessions: { id: string; startAt: string; occurrenceDate: CalendarDate; groupId: string; groupName: string | null }[]
  skippedStarted: number
}

/** What a notice would cover, for the form's "covers N sessions" line (read only; the same grants as `POST`). */
export async function previewAbsenceNotice(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  query: {
    personId: string
    kind: AbsenceNoticeKind
    occurrenceId?: string
    startsOn?: CalendarDate
    endsOn?: CalendarDate
  },
  now: Date = new Date(),
): Promise<AbsenceNoticePreview> {
  const em = ctx.container.resolve<EntityManager>('em').fork()
  if (!(await findPersons(ctx.container, scope, [query.personId], em)).has(query.personId)) notFound()
  const { today } = await clubClock(ctx.container, scope, now, em)
  let startsOn = query.startsOn ?? today
  let endsOn: CalendarDate | null = query.kind === 'open' ? null : (query.endsOn ?? startsOn)
  if (query.kind === 'session') {
    const occurrence = query.occurrenceId
      ? await em.findOne(Occurrence, { id: query.occurrenceId, ...scope, deletedAt: null })
      : null
    if (!occurrence) notFound()
    startsOn = occurrence.occurrenceDate
    endsOn = occurrence.occurrenceDate
  }
  const grants = await scopeContract.resolve(ctx)
  await noticeActingRole(ctx, scope, grants, query.personId, { from: startsOn, to: endsOn ?? FAR_FUTURE }, em)
  const input: NoticeSessionsInput = {
    personId: query.personId,
    kind: query.kind,
    occurrenceId: query.occurrenceId ?? null,
    startsOn,
    endsOn: endsOn !== null && endsOn < startsOn ? startsOn : endsOn,
  }
  const { covered, skippedStarted } = await noticeSessions(ctx, em, scope, input, now)
  const groups = await findGroups(ctx.container, scope, [...new Set(covered.map((row) => row.groupId))], em)
  return {
    startsOn,
    endsOn,
    sessions: covered.map((row) => ({
      id: row.id,
      startAt: row.startAt.toISOString(),
      occurrenceDate: row.occurrenceDate,
      groupId: row.groupId,
      groupName: groups.get(row.groupId)?.name ?? null,
    })),
    skippedStarted: skippedStarted.length,
  }
}

/** The notices behind attendance rows, for the coach's list (no note). */
export async function noticesByIds(
  em: EntityManager,
  scope: ActivitiesScope,
  ids: readonly string[],
): Promise<Map<string, AbsenceNotice>> {
  if (ids.length === 0) return new Map()
  const rows = await em.find(AbsenceNotice, { ...scope, id: { $in: [...new Set(ids)] }, deletedAt: null })
  return new Map(rows.map((row) => [row.id, row]))
}
