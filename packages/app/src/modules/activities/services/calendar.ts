// The role calendars behind `GET /api/activities/calendar` and the member session view (club spec REQ-006, API row
// `/api/activities/calendar`, `/club`, `/club/calendar`, `/club/occurrences/[id]`; foundation II P-23; #32): a
// participant's own sessions (`as=self`), one calendar of every ward across every section (`as=guardian`), a coach's
// groups and substitutions (`as=coach`), a coordinator's sections (`as=coordinator`). Member reads never use
// `activities.view`: they are narrowed to the caller's own or wards' participant memberships, so a session outside
// them does not exist for the caller (404). Each item carries the declaration kind of its activity type, whether
// declarations are still open, the concerned persons' declarations and what they may do, and — for a guardian under
// `show_called_up_children = consented` — the names of the other called-up children whose guardians consented.
import { sessionSzsp, type SessionSzsp } from './szsp-view'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import {
  addCalendarDays,
  calendarDateInZone,
  findActingRole,
  isServedCalendarRange,
  scopeWhere,
  type CalendarDate,
  type DateWindow,
  type GrantKind,
  type Scope,
  zonedInstant,
} from '@vereino/core'
import { foundationErrors, scopeContract, scopeDenialCode } from '@/modules/foundation'
import { activitiesErrors } from '../api/errors'
import { Activity, Attendance, AttendancePolicy, Occurrence } from '../data/entities'
import type { CalendarItemPerspective, CalendarPerspective } from '../data/validators'
import type { ActivityType, OccurrenceStatus } from '../lib/activities-rules'
import { confirmByIso, deadlinePassed, effectiveConfirmByMinutes } from '../lib/confirm-by'
import { gatheringIso } from '../lib/gathering'
import { storedVenue, type TypedVenue } from '../lib/venue'
import {
  declarationOutcome,
  declarationSummary,
  declarationWindow,
  isMinorOn,
  resolvePolicy,
  type Declared,
  type DeclarationKind,
  type DeclarationStatus,
  type DeclarationSummary,
} from '../lib/policy'
import { policyRows } from '../commands/attendance'
import { cancelRoleOf, mayEditSession } from '../commands/occurrences'
import { partEventOf, type PartEvent } from './club-event-scope'
import { clubEventRefs, type ClubEventRef } from './club-events'
import { PLAN_KINDS, scheduleTarget } from '../commands/shared'
import { TAKE_OVER_KINDS } from '../commands/substitutions'
import {
  activeGuardians,
  attendanceSettings,
  findPersons,
  findPlaces,
  membershipsOf,
  presenceConsents,
  rosterOn,
  type ActivitiesScope,
} from './directory'
import { activityLabels, activityTeams, nameMaps } from './read'
import { sentSquads } from './squads'
import { calledUpAmong, calledUpStatus, isSquadActivityType } from '../lib/squads'
import {
  closedByOf,
  substituteForOf,
  substitutionHistory,
  type ClosedBy,
  type SubstituteFor,
  type SubstitutionHistoryItem,
} from './substitutions'
import { scoreView, showsScore, type ScoreView } from '../lib/score'
import { correctionProblem, takeOverProblem } from '../lib/substitutions'

export type CalendarDeclarationView = {
  attendanceId: string
  declared: Declared
  declarationStatus: DeclarationStatus
  declaredAt: string | null
  pendingUntil: string | null
  guardianDecidedAt: string | null
  /** The absence notice whose "no" this is (absence notices spec, #1420); null otherwise. */
  absenceNoticeId: string | null
  updatedAt: string
}

/** One person the item concerns (the caller, or a ward) with their declaration and what they may do now. */
export type CalendarPersonView = {
  personId: string
  firstName: string
  lastName: string
  declaration: CalendarDeclarationView | null
  /** The person may declare now: declarations are open and the policy does not reserve it for the guardian. */
  canDeclare: boolean
  /** A declaration by this minor waits for the guardian (`guardian_confirm`). */
  needsGuardianConfirmation: boolean
  /** Only the guardian declares for this minor (`guardian_only`). */
  guardianOnly: boolean
  /**
   * Match call-up (#1927, REQ-SQ02): true or false once a squad of a match, sparring or tournament was sent, null
   * without one (the whole group is called up). The calendar feed leaves it out.
   */
  calledUp?: boolean | null
}

export type CalendarOccurrenceView = {
  id: string
  activityId: string
  activityName: string | null
  activityType: ActivityType | null
  groupId: string
  groupName: string | null
  sectionId: string
  sectionName: string | null
  occurrenceDate: CalendarDate
  startAt: string
  endAt: string
  /** The gathering instant before the start (DD-43), or null when the session has none. */
  gatheringAt: string | null
  /** The declaration deadline (REQ-A07), or null when the session has none or is not of a `confirm` kind. */
  confirmBy: string | null
  /** True from the deadline until the start: members can no longer declare (DD-A02). */
  deadlinePassed: boolean
  /** The club place; null at a typed venue (REQ-A08), whose name and address then fill `placeName` and `placeAddress`. */
  placeId: string | null
  /** The typed venue (REQ-A08), or null at a club place. */
  venue: TypedVenue | null
  placeName: string | null
  placeAddress: string | null
  placeGeoLat: number | null
  placeGeoLng: number | null
  /** A place outside the club's own (an away venue) or a typed venue: the cards link its map (REQ-A13). */
  placeExternal: boolean
  /** The activity is an away trip: the score lists the opponent first in `scoreHome`'s slot (REQ-A15). */
  isAway: boolean
  /** The recorded score of a match or sparring (REQ-A15), or null. */
  score: ScoreView | null
  coachPersonId: string | null
  coachName: string | null
  /** The session's own coach when the current coach is a substitute (E06-S13 #95), else null. */
  substituteForPersonId: string | null
  substituteForName: string | null
  /** The opponent of a match or sparring (README M-04, #93). */
  opponentName: string | null
  /** The invited external teams of a tournament or another event (#93). */
  invitedTeamNames: string[]
  /** The club event a part session belongs to (club events spec REQ-T03); null for any other session. */
  clubEvent: ClubEventRef | null
  status: OccurrenceStatus
  cancelReason: string | null
  isDetached: boolean
  needsReschedule: boolean
  updatedAt: string
}

export type CalendarEntry = {
  occurrence: CalendarOccurrenceView
  declarationKind: DeclarationKind
  declarationsOpen: boolean
  /** The caller (`self`) or the wards the session concerns (`guardian`); empty for staff perspectives. */
  persons: CalendarPersonView[]
  /** Staff perspectives: the session's declaration counts per the kind (AC-007). */
  summary?: DeclarationSummary
  /** `as=guardian` under `show_called_up_children = consented`: other children whose guardian consented. */
  calledUpChildren?: { personId: string; firstName: string; lastName: string }[]
  /** `GET /calendar/{id}?as=coach` (#199): false when `coach_may_cancel` is off and the caller only coaches the session. */
  mayCancel?: boolean
  /**
   * `GET /calendar/{id}?as=coach` (#270, DD-A05, D-049): the caller may edit the planned session — as its coordinator,
   * the club administrator or a coach of its group, a single session of a series too.
   */
  mayEdit?: boolean
  /**
   * `GET /calendar/{id}?as=coach|coordinator` (D-049, #1003): the session belongs to a series (its activity has a
   * recurrence rule), so a move keeps it at a club place (`venue_requires_one_off`) and leaves the series as it is.
   */
  seriesSession?: boolean
  /**
   * `GET /calendar/{id}?as=coach` (REQ-A14, #272): the caller — a coach or assistant of the group — may take over the
   * planned session, which has no coach.
   */
  mayTakeOver?: boolean
  /**
   * `GET /calendar/{id}?as=coach|coordinator` (REQ-A10, #273): the caller — a coordinator of the section or the club
   * administrator — may assign a substitute or change the coach of the planned session.
   */
  mayAssign?: boolean
  /** `GET /calendar/{id}?as=coach` (REQ-A15): the session takes a score now (a started match or sparring). */
  mayScore?: boolean
  /** `GET /calendar/{id}?as=coach` (REQ-A13): the substitution history, oldest first. */
  substitutions?: SubstitutionHistoryItem[]
  /** `GET /calendar/{id}?as=coach|coordinator` (#1582, REQ-CS05): who closed the session and when, or null. */
  closedBy?: ClosedBy | null
  /** `GET /calendar/{id}?as=coach|coordinator` (#1582, REQ-CS06): the caller may correct the done session's coach. */
  mayCorrectCoach?: boolean
}

export type CalendarResult = {
  items: CalendarEntry[]
  timeZone: string
  from: CalendarDate
  to: CalendarDate
}

/** What the calendar reads need of a command context: only the request container (#1827, the sessionless feed). */
export type CalendarReadContext = Pick<CommandRuntimeContext, 'container'>

/**
 * The member calendar's options. `feed` (calendar subscription feed spec *Refactor*, #1827): the personal calendar
 * feed's read, which never shows declarations, policies or other children's names — they are not read at all, and
 * each person carries only their first name.
 */
export type MemberCalendarOptions = { onlyOccurrenceId?: string; feed?: boolean }

type CalendarQuery = {
  from: CalendarDate
  to: CalendarDate
  as: CalendarPerspective
  personId?: string
  sectionId?: string
}

function iso(value: Date): string {
  return value.toISOString()
}

function grantIds(scope: Scope, kind: GrantKind): string[] {
  return scope.filter((grant) => grant.kind === kind).flatMap((grant) => [...(grant.ids ?? [])])
}

/** The persons a member perspective reads for: the caller (`self`) or the wards (`guardian`, optionally one). */
async function memberPersons(scope: Scope, as: 'self' | 'guardian', personId?: string): Promise<string[]> {
  if (as === 'self') {
    const self = grantIds(scope, 'self')[0]
    // No `self` grant: the account is not linked to a person of this club (#76, #155).
    if (!self) return foundationErrors.throw(scopeDenialCode(scope))
    if (personId && personId !== self) return foundationErrors.throw('scope_denied')
    return [self]
  }
  const wards = grantIds(scope, 'guardian')
  if (personId) {
    if (!wards.includes(personId)) return foundationErrors.throw('scope_denied')
    return [personId]
  }
  return wards
}

/** The user's feature check for a staff perspective; `userId` is the session's user, or a feed's holder (#1827). */
export async function assertStaffFeature(
  ctx: CalendarReadContext,
  userId: string | undefined,
  scope: ActivitiesScope,
  feature: string,
): Promise<void> {
  if (!userId) return foundationErrors.throw('scope_denied')
  const rbac = ctx.container.resolve<RbacService>('rbacService')
  if (!(await rbac.userHasAllFeatures(userId, [feature], scope))) return foundationErrors.throw('scope_denied')
}

type Names = Awaited<ReturnType<typeof nameMaps>> & {
  activities: Awaited<ReturnType<typeof activityLabels>>
  teams: Awaited<ReturnType<typeof activityTeams>>
  substitutions: Map<string, SubstituteFor>
  clubEvents: Map<string, ClubEventRef>
}

async function loadNames(ctx: CalendarReadContext, scope: ActivitiesScope, rows: Occurrence[]): Promise<Names> {
  const activityIds = rows.map((row) => row.activityId)
  const [names, activities, teams, substitutions, clubEvents] = await Promise.all([
    nameMaps(ctx.container, scope, {
      groupIds: rows.map((row) => row.groupId),
      sectionIds: rows.map((row) => row.sectionId),
      placeIds: rows.flatMap((row) => (row.placeId ? [row.placeId] : [])),
      personIds: rows.flatMap((row) => (row.coachPersonId ? [row.coachPersonId] : [])),
    }),
    activityLabels(ctx.container, scope, activityIds),
    activityTeams(ctx.container, scope, activityIds),
    substituteForOf(
      ctx.container,
      scope,
      rows.map((row) => ({ id: row.id, coachPersonId: row.coachPersonId ?? null })),
    ),
    clubEventRefs(ctx.container, scope, activityIds),
  ])
  return { ...names, activities, teams, substitutions, clubEvents }
}

/** The club places of the sessions; a session at a typed venue (REQ-A08) has none. */
function placeDetails(ctx: CalendarReadContext, scope: ActivitiesScope, placeIds: readonly (string | null)[]) {
  return findPlaces(
    ctx.container,
    scope,
    placeIds.filter((id): id is string => id !== null),
  )
}

function occurrenceView(
  row: Occurrence,
  names: Names,
  places: Awaited<ReturnType<typeof placeDetails>>,
  kind: DeclarationKind,
  now: Date,
): CalendarOccurrenceView {
  const confirmByMinutes = effectiveConfirmByMinutes(kind, row.confirmByMinutesBefore)
  const activity = names.activities.get(row.activityId)
  const teams = names.teams.get(row.activityId)
  const venue = storedVenue(row)
  const place = row.placeId ? places.get(row.placeId) : undefined
  const substitution = names.substitutions.get(row.id)
  return {
    id: row.id,
    activityId: row.activityId,
    activityName: activity?.name ?? null,
    activityType: (activity?.type as ActivityType | undefined) ?? null,
    groupId: row.groupId,
    groupName: names.groups.get(row.groupId) ?? null,
    sectionId: row.sectionId,
    sectionName: names.sections.get(row.sectionId) ?? null,
    occurrenceDate: row.occurrenceDate,
    startAt: iso(row.startAt),
    endAt: iso(row.endAt),
    gatheringAt: gatheringIso(row.startAt, row.gatheringMinutesBefore),
    confirmBy: confirmByIso(row.startAt, confirmByMinutes),
    deadlinePassed: deadlinePassed(row.startAt, confirmByMinutes, now),
    placeId: row.placeId,
    venue,
    placeName: venue?.name ?? place?.name ?? null,
    placeAddress: venue?.address ?? place?.address ?? null,
    placeGeoLat: place?.geoLat ?? null,
    placeGeoLng: place?.geoLng ?? null,
    placeExternal: venue !== null || place?.isExternal === true,
    isAway: activity?.isAway ?? false,
    score: scoreView(row),
    coachPersonId: row.coachPersonId ?? null,
    coachName: row.coachPersonId ? (names.persons.get(row.coachPersonId) ?? null) : null,
    substituteForPersonId: substitution?.personId ?? null,
    substituteForName: substitution?.name ?? null,
    opponentName: teams?.opponentName ?? null,
    invitedTeamNames: teams?.invitedTeamNames ?? [],
    clubEvent: names.clubEvents.get(row.activityId) ?? null,
    status: row.status,
    cancelReason: row.cancelReason ?? null,
    isDetached: row.isDetached,
    needsReschedule: row.needsReschedule,
    updatedAt: iso(row.updatedAt),
  }
}

function declarationView(row: Attendance | undefined): CalendarDeclarationView | null {
  if (!row) return null
  return {
    attendanceId: row.id,
    declared: row.declared,
    declarationStatus: row.declarationStatus,
    declaredAt: row.declaredAt?.toISOString() ?? null,
    pendingUntil: row.pendingUntil?.toISOString() ?? null,
    guardianDecidedAt: row.guardianDecidedAt?.toISOString() ?? null,
    absenceNoticeId: row.absenceNoticeId ?? null,
    updatedAt: iso(row.updatedAt),
  }
}

const activeOn = (period: { validFrom: CalendarDate; validTo: CalendarDate | null }, date: CalendarDate): boolean =>
  period.validFrom <= date && (period.validTo === null || period.validTo >= date)

/**
 * The sessions a window shows: those whose slot (`occurrence_date`) is one of its days, and those that start on one of
 * its club-zone days. A moved session keeps its slot, while the week grids place it by `startAt`; read by the slot
 * alone, a session moved past the end of the shown week appeared in neither week. Reading both keeps every session the
 * slot read returned (the Today tile and the coach views rely on it). The memberships and the roster stay read on the
 * slot.
 */
function inWindow(window: DateWindow, timeZone: string) {
  return {
    $or: [
      { occurrenceDate: { $gte: window.from, $lte: window.to } },
      {
        startAt: {
          $gte: zonedInstant(window.from, '00:00', timeZone),
          $lt: zonedInstant(addCalendarDays(window.to, 1), '00:00', timeZone),
        },
      },
    ],
  }
}

/**
 * The member calendar: the sessions of the groups the persons are participants of on each session date, in the window,
 * with each concerned person's declaration and options.
 */
export async function memberCalendar(
  ctx: CalendarReadContext,
  scope: ActivitiesScope,
  as: 'self' | 'guardian',
  personIds: string[],
  window: DateWindow,
  timeZone: string,
  now: Date,
  options: MemberCalendarOptions = {},
): Promise<CalendarEntry[]> {
  const { onlyOccurrenceId, feed = false } = options
  if (personIds.length === 0) return []
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const memberships = (await membershipsOf(ctx.container, scope, personIds, window)).filter(
    (membership) => membership.role === 'participant',
  )
  const groupIds = [...new Set(memberships.map((membership) => membership.groupId))]
  if (groupIds.length === 0) return []
  const rows = await em.find(
    Occurrence,
    {
      ...scope,
      deletedAt: null,
      groupId: { $in: groupIds },
      ...(onlyOccurrenceId ? { id: onlyOccurrenceId } : inWindow(window, timeZone)),
    },
    { orderBy: { startAt: 'asc', id: 'asc' } },
  )
  const concerned = new Map<string, string[]>()
  for (const row of rows) {
    const persons = [
      ...new Set(
        memberships
          .filter((membership) => membership.groupId === row.groupId && activeOn(membership, row.occurrenceDate))
          .map((membership) => membership.personId),
      ),
    ].sort()
    if (persons.length > 0) concerned.set(row.id, persons)
  }
  const visible = rows.filter((row) => concerned.has(row.id))
  if (visible.length === 0) return []
  const occurrenceIds = visible.map((row) => row.id)
  const [names, places, persons, settings, policies, declarations] = await Promise.all([
    loadNames(ctx, scope, visible),
    placeDetails(
      ctx,
      scope,
      visible.map((row) => row.placeId),
    ),
    findPersons(ctx.container, scope, personIds),
    attendanceSettings(ctx.container, scope),
    // The feed shows no declaration and no policy (DD-CF05): neither is read.
    feed ? Promise.resolve([]) : em.find(AttendancePolicy, { ...scope, deletedAt: null }).then(policyRows),
    feed
      ? Promise.resolve([] as Attendance[])
      : em.find(Attendance, {
          ...scope,
          deletedAt: null,
          occurrenceId: { $in: occurrenceIds },
          personId: { $in: personIds },
        }),
  ])
  const declarationByKey = new Map(declarations.map((row) => [`${row.occurrenceId}:${row.personId}`, row]))
  // Match call-up (#1927, DD-SQ04): the sent squads of the visible match, sparring and tournament sessions; a session
  // without one calls up the whole group, as before. The feed shows no call-up and reads none.
  const squadRows = feed
    ? []
    : visible.filter((row) => isSquadActivityType(names.activities.get(row.activityId)?.type ?? null))
  const squads = new Map(
    [
      ...(await sentSquads(
        em,
        scope,
        squadRows.map((row) => row.id),
      )),
    ].map(([id, squad]) => [id, squad.members]),
  )
  const calledUp =
    !feed && as === 'guardian' && settings.showCalledUpChildren === 'consented'
      ? await calledUpChildren(ctx, scope, visible, personIds, squads)
      : null
  return visible.map((row) => {
    const activity = names.activities.get(row.activityId)
    const activityType = (activity?.type as ActivityType | undefined) ?? 'other'
    const kind = settings.declarationKinds[activityType] ?? 'confirm'
    // DD-A02: after the deadline of a `confirm` session the member can no longer declare.
    const open =
      declarationWindow(row, now) === 'open' &&
      !deadlinePassed(row.startAt, effectiveConfirmByMinutes(kind, row.confirmByMinutesBefore), now)
    const policy = resolvePolicy(policies, { groupId: row.groupId, activityType, isAway: activity?.isAway === true })
    const personViews = (concerned.get(row.id) ?? []).map((personId): CalendarPersonView => {
      const person = persons.get(personId)
      const minor = isMinorOn(person?.birthDate ?? null, row.occurrenceDate)
      const selfOutcome = declarationOutcome({ actingRole: 'self', isMinor: minor, policy, now })
      const guardianOnly = as === 'self' && selfOutcome.kind === 'guardian_only'
      if (feed) {
        return {
          personId,
          firstName: person?.firstName ?? '',
          lastName: '',
          declaration: null,
          canDeclare: false,
          needsGuardianConfirmation: false,
          guardianOnly: false,
        }
      }
      return {
        personId,
        firstName: person?.firstName ?? '',
        lastName: person?.lastName ?? '',
        declaration: declarationView(declarationByKey.get(`${row.id}:${personId}`)),
        canDeclare: open && !guardianOnly,
        needsGuardianConfirmation: as === 'self' && selfOutcome.kind === 'pending_guardian',
        guardianOnly,
        // A concerned person is a participant of the group on the session's date, so on its roster.
        calledUp: calledUpStatus({ activityType, members: squads.get(row.id), personId, onRoster: true }),
      }
    })
    return {
      occurrence: occurrenceView(row, names, places, kind, now),
      declarationKind: kind,
      declarationsOpen: declarationWindow(row, now) === 'open',
      persons: personViews,
      ...(calledUp ? { calledUpChildren: calledUp.get(row.id) ?? [] } : {}),
    }
  })
}

/**
 * The other called-up children a guardian may see (REQ-006, R15, A09): the session's participants other than the
 * caller's own wards whose active guardian gave `share_presence_with_guardians_at` — first and last names only. A
 * session with a sent squad (match call-up spec REQ-SQ03, #1927) shows only its members: a child left out never appears.
 */
async function calledUpChildren(
  ctx: CalendarReadContext,
  scope: ActivitiesScope,
  rows: Occurrence[],
  ownWardIds: readonly string[],
  squads: ReadonlyMap<string, ReadonlySet<string>>,
): Promise<Map<string, { personId: string; firstName: string; lastName: string }[]>> {
  const own = new Set(ownWardIds)
  const rosters = await Promise.all(
    rows.map(async (row) => ({
      occurrenceId: row.id,
      date: row.occurrenceDate,
      participants: calledUpAmong(
        (await rosterOn(ctx.container, scope, row.groupId, row.occurrenceDate))
          .filter((member) => member.role === 'participant' && !own.has(member.personId))
          .map((member) => member.personId),
        squads.get(row.id),
      ),
    })),
  )
  const childIds = [...new Set(rosters.flatMap((roster) => roster.participants))]
  if (childIds.length === 0) return new Map()
  // Guardianships are checked on each session's date; one lookup per distinct date keeps it bounded.
  const dates = [...new Set(rosters.map((roster) => roster.date))]
  const guardiansByDate = new Map(
    await Promise.all(
      dates.map(async (date) => [date, await activeGuardians(ctx.container, scope, childIds, date)] as const),
    ),
  )
  const guardianIds = [...new Set([...guardiansByDate.values()].flatMap((byWard) => [...byWard.values()].flat()))]
  const consenting = await presenceConsents(ctx.container, scope, guardianIds)
  const persons = await findPersons(ctx.container, scope, childIds)
  const result = new Map<string, { personId: string; firstName: string; lastName: string }[]>()
  for (const roster of rosters) {
    const byWard = guardiansByDate.get(roster.date) ?? new Map<string, string[]>()
    const shown = roster.participants
      .filter((childId) => (byWard.get(childId) ?? []).some((guardianId) => consenting.has(guardianId)))
      .flatMap((childId) => {
        const person = persons.get(childId)
        return person ? [{ personId: childId, firstName: person.firstName, lastName: person.lastName }] : []
      })
      .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName))
    result.set(roster.occurrenceId, shown)
  }
  return result
}

function isNoGrant(where: Record<string, unknown>): boolean {
  const id = where.id
  return typeof id === 'object' && id !== null && (id as { $exists?: unknown }).$exists === false
}

/**
 * The staff calendar's options. `feed` (calendar subscription feed spec phase 2, #1852): the personal calendar feed's
 * coach perspective, which shows no declaration counts — neither the declarations nor the rosters are read, and the
 * entries carry no `summary`.
 */
export type StaffCalendarOptions = { feed?: boolean }

/** The staff calendars: a coach's groups and own sessions, a coordinator's sections — through the record scope. */
export async function staffCalendar(
  ctx: CalendarReadContext,
  scope: ActivitiesScope,
  grants: Scope,
  as: 'coach' | 'coordinator',
  window: DateWindow,
  timeZone: string,
  now: Date,
  sectionId?: string,
  onlyOccurrenceId?: string,
  options: StaffCalendarOptions = {},
): Promise<CalendarEntry[]> {
  const { feed = false } = options
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const kinds: readonly GrantKind[] = as === 'coach' ? ['coach'] : ['coordinator', 'club_admin']
  const scoped = scopeWhere(grants, kinds, { sectionId: 'sectionId', groupId: 'groupId', occurrenceId: 'id' })
  // `scopeWhere` answers `{ id: { $exists: false } }` when no grant matches (a coach's session-id grants give `$in`).
  const noGrant = isNoGrant(scoped)
  if (noGrant && as === 'coordinator') return []
  const self = grantIds(grants, 'self')[0]
  const where =
    as === 'coach'
      ? noGrant
        ? self
          ? { coachPersonId: self }
          : null
        : self
          ? { $or: [scoped, { coachPersonId: self }] }
          : scoped
      : scoped
  if (where === null) return []
  const rows = await em.find(
    Occurrence,
    {
      ...scope,
      deletedAt: null,
      ...(onlyOccurrenceId ? {} : inWindow(window, timeZone)),
      // The requested section (or session) narrows the scope filter, never replaces it.
      $and: [
        where as object,
        ...(sectionId ? [{ sectionId }] : []),
        ...(onlyOccurrenceId ? [{ id: onlyOccurrenceId }] : []),
      ],
    },
    { orderBy: { startAt: 'asc', id: 'asc' } },
  )
  if (rows.length === 0) return []
  const [names, places, settings, declarations] = await Promise.all([
    loadNames(ctx, scope, rows),
    placeDetails(
      ctx,
      scope,
      rows.map((row) => row.placeId),
    ),
    attendanceSettings(ctx.container, scope),
    // The feed shows no declaration counts (DD-CF05): neither the declarations nor the rosters are read.
    feed
      ? Promise.resolve([] as Attendance[])
      : em.find(Attendance, { ...scope, deletedAt: null, occurrenceId: { $in: rows.map((row) => row.id) } }),
  ])
  if (feed) {
    return rows.map((row) => {
      const activityType = (names.activities.get(row.activityId)?.type as ActivityType | undefined) ?? 'other'
      const kind = settings.declarationKinds[activityType] ?? 'confirm'
      return {
        occurrence: occurrenceView(row, names, places, kind, now),
        declarationKind: kind,
        declarationsOpen: declarationWindow(row, now) === 'open',
        persons: [],
      }
    })
  }
  const rosters = await Promise.all(
    rows.map(async (row) => [row.id, await rosterOn(ctx.container, scope, row.groupId, row.occurrenceDate)] as const),
  )
  const rosterById = new Map(rosters)
  return rows.map((row) => {
    const activity = names.activities.get(row.activityId)
    const activityType = (activity?.type as ActivityType | undefined) ?? 'other'
    const kind = settings.declarationKinds[activityType] ?? 'confirm'
    const participants = (rosterById.get(row.id) ?? [])
      .filter((member) => member.role === 'participant')
      .map((member) => member.personId)
    return {
      occurrence: occurrenceView(row, names, places, kind, now),
      declarationKind: kind,
      declarationsOpen: declarationWindow(row, now) === 'open',
      persons: [],
      summary: declarationSummary(
        kind,
        participants,
        declarations.filter((declaration) => declaration.occurrenceId === row.id),
      ),
    }
  })
}

/** What the staff reads tell the session page about one session (REQ-A10, E10-S08 #273). */
export type SessionActionFlags = {
  mayAssign: boolean
  mayEdit: boolean
  mayTakeOver: boolean
  /** #1582 (REQ-CS06): the caller may correct the coach of the done session; its month is still open. */
  mayCorrectCoach: boolean
}

/**
 * The commands' own checks, so a read never offers more than the server accepts: `mayAssign` — a planned session and a
 * coordinator or administrator grant on it (`activities.occurrences.assign_coach`); `mayEdit` — a planned session the
 * caller may edit (`mayEditSession`, DD-A05, D-049); `mayTakeOver` — a planned session without a coach that has not ended, and
 * a coach grant on its group (REQ-A14).
 */
export function sessionActionFlags(
  grants: Scope,
  row: Pick<Occurrence, 'id' | 'tenantId' | 'organizationId' | 'sectionId' | 'groupId' | 'occurrenceDate'>,
  state: { status: OccurrenceStatus; coachPersonId: string | null; endAt: Date },
  now: Date,
  part: PartEvent | null = null,
  today: string | null = null,
): SessionActionFlags {
  const target = scheduleTarget(row, row.id)
  const planned = state.status === 'planned'
  const plans = findActingRole(grants, PLAN_KINDS, target) !== null
  return {
    mayAssign: planned && plans,
    // #1582 (`activities.occurrences.correct_coach`): a done session of the club's current or previous month.
    mayCorrectCoach:
      plans &&
      today !== null &&
      correctionProblem({ status: state.status, occurrenceDate: row.occurrenceDate }, today) === null,
    // DD-T06: on the session of a club event's part only the event's managers edit (club events spec, #376).
    mayEdit: planned && mayEditSession(grants, row, part),
    mayTakeOver: takeOverProblem(state, now) === null && findActingRole(grants, TAKE_OVER_KINDS, target) !== null,
  }
}

/** `GET /api/activities/calendar`. */
export async function readCalendar(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  query: CalendarQuery,
  now: Date = new Date(),
): Promise<CalendarResult> {
  const window = { from: query.from, to: query.to }
  if (!isServedCalendarRange(window)) await activitiesErrors.throw('calendar_range_invalid')
  const grants = await scopeContract.resolve(ctx)
  const { timeZone } = await attendanceSettings(ctx.container, scope)
  let items: CalendarEntry[]
  if (query.as === 'self' || query.as === 'guardian') {
    const personIds = await memberPersons(grants, query.as, query.personId)
    items = await memberCalendar(ctx, scope, query.as, personIds, window, timeZone, now)
  } else {
    await assertStaffFeature(ctx, ctx.auth?.sub, scope, query.as === 'coach' ? 'activities.coach' : 'activities.view')
    items = await staffCalendar(ctx, scope, grants, query.as, window, timeZone, now, query.sectionId)
  }
  return { items, timeZone, from: query.from, to: query.to }
}

/**
 * `GET /api/activities/calendar/{id}`: one session of the member calendar, or null when it is not in it. As the coach
 * (E06-S15 #97) it is the session of `as=coach` — one of the coach's groups or the session they are assigned to — with
 * the declaration summary; a session outside that scope answers 403 `scope_denied` (the attendance list's answer), so
 * the page says "This is not your session" and shows none of it. The coach's entry says whether they may cancel it
 * (`mayCancel`, #199). As the coordinator (`as=coordinator`, E10-S08 #273) it is the session of a section they
 * coordinate, under the same rule, with the same flags and `mayAssign`.
 */
export async function readCalendarItem(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  id: string,
  as: CalendarItemPerspective,
  personId: string | undefined,
  now: Date = new Date(),
): Promise<(CalendarEntry & { timeZone: string; szsp?: SessionSzsp | null }) | null> {
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const row = await em.findOne(
    Occurrence,
    { id, ...scope, deletedAt: null },
    {
      fields: [
        'id',
        'tenantId',
        'organizationId',
        'sectionId',
        'groupId',
        'occurrenceDate',
        'activityId',
        'completedByPersonId',
        'completedAt',
      ],
    },
  )
  if (!row) return null
  const grants = await scopeContract.resolve(ctx)
  // The one session is read by its id; the window (its slot) only scopes the memberships and the roster.
  const window = { from: row.occurrenceDate, to: row.occurrenceDate }
  const { timeZone } = await attendanceSettings(ctx.container, scope)
  let item: (CalendarEntry & { szsp?: SessionSzsp | null }) | undefined
  if (as === 'coach' || as === 'coordinator') {
    // E10-S08 (#273): the coordinator reads the session of a section they coordinate (`as=coordinator` of the
    // calendar); any other session of the club answers 403 like the coach's.
    await assertStaffFeature(ctx, ctx.auth?.sub, scope, as === 'coach' ? 'activities.coach' : 'activities.view')
    item = (await staffCalendar(ctx, scope, grants, as, window, timeZone, now, undefined, row.id)).at(0)
    if (!item) return foundationErrors.throw('scope_denied')
    const { occurrence } = item
    const recurring = Boolean((await activityOf(em, scope, occurrence.activityId))?.recurrenceRule)
    const part = await partEventOf(em, scope, occurrence.activityId)
    item = {
      ...item,
      mayCancel: (await cancelRoleOf(ctx.container, grants, row, em)) !== null,
      ...sessionActionFlags(
        grants,
        row,
        { status: occurrence.status, coachPersonId: occurrence.coachPersonId, endAt: new Date(occurrence.endAt) },
        now,
        part,
        calendarDateInZone(now, timeZone),
      ),
      seriesSession: recurring,
      mayScore: showsScore(occurrence.activityType, occurrence, now),
      substitutions: await substitutionHistory(ctx.container, scope, row.id),
      // #1582 (REQ-CS05): who closed the session and when.
      closedBy: await closedByOf(ctx.container, scope, row),
      // SZSP copy view spec phase 2 (#1021): the PZPN type of a school session, for the coach's session edit.
      szsp: await sessionSzsp(ctx.container, scope, row.id, em),
    }
  } else {
    const personIds = await memberPersons(grants, as, personId)
    item = (await memberCalendar(ctx, scope, as, personIds, window, timeZone, now, { onlyOccurrenceId: row.id })).at(0)
  }
  if (!item) return null
  return { ...item, timeZone }
}

/** The activity of a session, for callers that need its type outside the calendar (the Today tile's labels). */
export async function activityOf(
  em: EntityManager,
  scope: ActivitiesScope,
  activityId: string,
): Promise<Activity | null> {
  return em.findOne(Activity, { id: activityId, ...scope })
}

/** One session as the calendars describe it (names, place details), for the coach's attendance list (#33). */
export async function describeOccurrence(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  row: Occurrence,
  kind: DeclarationKind,
  now: Date,
): Promise<CalendarOccurrenceView> {
  const [names, places] = await Promise.all([loadNames(ctx, scope, [row]), placeDetails(ctx, scope, [row.placeId])])
  return occurrenceView(row, names, places, kind, now)
}
