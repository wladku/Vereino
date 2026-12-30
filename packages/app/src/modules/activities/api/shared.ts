// Shared pieces of the `activities` routes: the grant kinds each read allows, their column maps, list-item serializers,
// the name enrichment of list rows and the OpenAPI schemas. Lists filter with `scopeWhere` and the detail routes guard
// with `assertInScope` on the same kinds, so a list and a detail agree by construction (foundation spec P-03).
import { z } from 'zod'
import type { CrudCtx } from '@open-mercato/shared/lib/crud/factory'
import type { GrantKind, ScopeColumnMap } from '@vereino/core'
import { scopeContract } from '@/modules/foundation'
import { cancelRolesOf } from '../commands/occurrences'
import type { Attendance } from '../data/entities'
import {
  ABSENCE_CATEGORIES,
  ABSENCE_NOTICE_KINDS,
  ABSENCE_NOTICE_STATUSES,
  ABSENCE_REPORTED_AS,
} from '../lib/absence-notices'
import {
  ACTUAL_ATTENDANCE,
  DECLARATION_KINDS,
  DECLARATION_SOURCES,
  DECLARATION_STATUSES,
  DECLARED_VALUES,
} from '../lib/policy'
import { confirmByIso, deadlinePassed } from '../lib/confirm-by'
import { COVER_CONFIRMATION_RULES, COVER_REQUEST_STATUSES } from '../lib/cover-requests'
import { gatheringIso } from '../lib/gathering'
import { clubEventRefs, type ClubEventRef } from '../services/club-events'
import { activityLabels, nameMaps } from '../services/read'
import { substituteForOf } from '../services/substitutions'
import { SUBSTITUTION_KINDS } from '../lib/substitutions'

/**
 * Who reads activities and sessions (club spec *Users, Permissions, and Scope*): a coach of the group
 * (`coached_group_ids`), the coordinator of its section, the club administrator. Least-privileged first (DD-F08).
 */
export const SCHEDULE_READ_KINDS: readonly GrantKind[] = ['coach', 'coordinator', 'club_admin']

/** `activities_activities` columns of the query engine (snake_case). */
export const ACTIVITY_LIST_COLUMNS: ScopeColumnMap = { sectionId: 'section_id', groupId: 'group_id' }

/** `activities_occurrences` columns; a substitute coach's grant names the session itself. */
export const OCCURRENCE_LIST_COLUMNS: ScopeColumnMap = {
  sectionId: 'section_id',
  groupId: 'group_id',
  occurrenceId: 'id',
}

/** List entity ids: `<module>:<snake_case of the ORM class>` (lesson `query-engine-entity-ids-and-acl-depends-on`). */
export const ACTIVITY_ENTITY_ID = 'activities:activity'
export const OCCURRENCE_ENTITY_ID = 'activities:occurrence'

type Row = Record<string, unknown>

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)
const bool = (value: unknown): boolean => value === true || value === 't' || value === 'true'

function iso(value: unknown): string | null {
  let date: Date | null = null
  if (value instanceof Date) date = value
  else if (typeof value === 'string' || typeof value === 'number') date = new Date(value)
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null
}

/** A `date` column as `YYYY-MM-DD`; the driver may hand back a string or a Date at midnight UTC. */
function calendarDate(value: unknown): string | null {
  if (typeof value === 'string') return value.slice(0, 10)
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10)
  return null
}

/** A `time` column as `HH:mm`. */
function wallTime(value: unknown): string | null {
  return typeof value === 'string' ? value.slice(0, 5) : null
}

/** A `uuid[]` column: an array, or the Postgres literal `{a,b}` some drivers return. */
function uuidList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((entry): entry is string => typeof entry === 'string')
  if (typeof value === 'string' && value.startsWith('{') && value.length > 2) return value.slice(1, -1).split(',')
  return []
}

/** The typed venue of a row (REQ-A08), or null for a row at a club place. */
function venueOfRow(row: Row): { name: string; address: string } | null {
  const name = text(row.venue_name)
  return name ? { name, address: text(row.venue_address) ?? '' } : null
}

/** A session's substitution history, oldest first (E06-S13); entries are never edited. */
export const substitutionHistorySchema = z
  .array(
    z.object({
      id: z.uuid(),
      kind: z.enum(SUBSTITUTION_KINDS),
      previousCoachPersonId: z.string().nullable(),
      previousCoachName: z.string().nullable(),
      newCoachPersonId: z.string().nullable(),
      newCoachName: z.string().nullable(),
      reason: z.string().nullable(),
      decidedByPersonId: z.uuid(),
      decidedByName: z.string().nullable(),
      actingRole: z.string(),
      createdAt: z.string(),
    }),
  )
  .describe('The substitution history, oldest first (E06-S13); entries are never edited.')

/** Who closed a session and when (coach substitutions spec REQ-CS05, #1582). */
export const closedBySchema = z
  .object({
    personId: z.string().nullable().describe('The person who closed it; null for an account without one.'),
    name: z.string().nullable(),
    at: z.string().describe('When the attendance list was closed.'),
  })
  .nullable()
  .describe(
    'Who closed the session and when (#1582); null while it is open or when it was closed before this was recorded.',
  )

/** The score of a match or sparring (REQ-A15): "home" is the club's team unless the activity is away. */
export const scoreSchema = z
  .object({ home: z.number().int(), away: z.number().int(), note: z.string().nullable() })
  .nullable()
  .describe('The recorded score of a match or sparring (REQ-A15), or null.')

/** The club event of a part session (club events spec REQ-T03, #376); null for any other session. */
export const clubEventRefSchema = z
  .object({ id: z.uuid(), name: z.string(), publicPath: z.string().nullable() })
  .nullable()
  .describe(
    'The club event this session is a part of, with the path of its public page while it is published; null for any other session.',
  )

/** The response shape of a typed venue (REQ-A08, DD-A03). */
export const venueResponseSchema = z
  .object({ name: z.string(), address: z.string() })
  .nullable()
  .describe('The venue typed in instead of a club place (REQ-A08); null at a club place, and then `placeId` is set.')

export function activityListItem(row: Row) {
  return {
    id: String(row.id),
    sectionId: text(row.section_id),
    groupId: text(row.group_id),
    name: text(row.name),
    type: text(row.type),
    placeId: text(row.default_place_id),
    venue: venueOfRow(row),
    coachPersonId: text(row.default_coach_person_id),
    opponentExternalTeamId: text(row.opponent_external_team_id),
    invitedExternalTeamIds: uuidList(row.invited_external_team_ids),
    recurrenceRule: text(row.recurrence_rule),
    startsOn: calendarDate(row.starts_on),
    endsOn: calendarDate(row.ends_on),
    startTime: wallTime(row.default_start_time),
    endTime: wallTime(row.default_end_time),
    generatedUntil: calendarDate(row.generated_until),
    gatheringMinutesBefore: integer(row.gathering_minutes_before),
    confirmByMinutesBefore: integer(row.confirm_by_minutes_before),
    description: text(row.description),
    publicNotes: text(row.public_notes),
    isActive: bool(row.is_active),
    isAway: bool(row.is_away),
    clubEventId: text(row.club_event_id),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

export type ActivityListItem = ReturnType<typeof activityListItem> & {
  groupName?: string | null
  groupKind?: string | null
  sectionName?: string | null
  placeName?: string | null
  coachName?: string | null
  /** The club event of a part's activity (#378: "Part of {event}" on B-13); null for any other activity. */
  clubEvent?: ClubEventRef | null
}

/** The gathering instant of a list row (DD-43), or null. */
function occurrenceGathering(startAt: unknown, minutes: unknown): string | null {
  const start = iso(startAt)
  return start ? gatheringIso(new Date(start), integer(minutes)) : null
}

/** The declaration deadline of a list row (REQ-A07): the instant, and whether it has passed before the start. */
function occurrenceDeadline(startAt: unknown, minutes: unknown, now: Date) {
  const start = iso(startAt)
  if (!start) return { confirmBy: null, deadlinePassed: false }
  const startDate = new Date(start)
  return {
    confirmBy: confirmByIso(startDate, integer(minutes)),
    deadlinePassed: deadlinePassed(startDate, integer(minutes), now),
  }
}

export function occurrenceListItem(row: Row) {
  return {
    id: String(row.id),
    activityId: text(row.activity_id),
    groupId: text(row.group_id),
    sectionId: text(row.section_id),
    occurrenceDate: calendarDate(row.occurrence_date),
    startAt: iso(row.start_at),
    endAt: iso(row.end_at),
    gatheringMinutesBefore: integer(row.gathering_minutes_before),
    gatheringAt: occurrenceGathering(row.start_at, row.gathering_minutes_before),
    confirmByMinutesBefore: integer(row.confirm_by_minutes_before),
    ...occurrenceDeadline(row.start_at, row.confirm_by_minutes_before, new Date()),
    placeId: text(row.place_id),
    venue: venueOfRow(row),
    coachPersonId: text(row.coach_person_id),
    status: text(row.status),
    cancelReason: text(row.cancel_reason),
    isDetached: bool(row.is_detached),
    needsReschedule: bool(row.needs_reschedule),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

export type OccurrenceListItem = ReturnType<typeof occurrenceListItem> & {
  activityName?: string | null
  activityType?: string | null
  groupName?: string | null
  placeName?: string | null
  coachName?: string | null
  substituteForPersonId?: string | null
  substituteForName?: string | null
  mayCancel?: boolean
}

function trustedScope(ctx: CrudCtx): { tenantId: string; organizationId: string } | null {
  const tenantId = ctx.auth?.tenantId
  const organizationId = ctx.selectedOrganizationId ?? ctx.auth?.orgId
  return tenantId && organizationId ? { tenantId, organizationId } : null
}

/** Adds the group, section, place and coach names to the activity rows the scope filter already admitted. */
export async function attachActivityNames(payload: { items?: unknown[] }, ctx: CrudCtx): Promise<void> {
  const items = (payload.items ?? []) as ActivityListItem[]
  const scope = trustedScope(ctx)
  if (items.length === 0 || !scope) return
  const [names, clubEvents] = await Promise.all([
    nameMaps(ctx.container, scope, {
      groupIds: items.flatMap((item) => (item.groupId ? [item.groupId] : [])),
      sectionIds: items.flatMap((item) => (item.sectionId ? [item.sectionId] : [])),
      placeIds: items.flatMap((item) => (item.placeId ? [item.placeId] : [])),
      personIds: items.flatMap((item) => (item.coachPersonId ? [item.coachPersonId] : [])),
    }),
    clubEventRefs(
      ctx.container,
      scope,
      items.flatMap((item) => (item.clubEventId ? [item.id] : [])),
    ),
  ])
  for (const item of items) {
    item.clubEvent = clubEvents.get(item.id) ?? null
    item.groupName = item.groupId ? (names.groups.get(item.groupId) ?? null) : null
    item.groupKind = item.groupId ? (names.groupKinds.get(item.groupId) ?? null) : null
    item.sectionName = item.sectionId ? (names.sections.get(item.sectionId) ?? null) : null
    // REQ-A08: a typed venue names itself.
    item.placeName = item.placeId ? (names.places.get(item.placeId) ?? null) : (item.venue?.name ?? null)
    item.coachName = item.coachPersonId ? (names.persons.get(item.coachPersonId) ?? null) : null
  }
}

/**
 * Adds the activity, group, place and coach names to the session rows the scope filter already admitted, whom the
 * coach of a substituted session stands in for (E06-S13 #95, the "(substitution)" badge), and whether the caller may
 * cancel each session (`mayCancel`, #215: the cancel command's own `cancelRoleOf`, so `coach_may_cancel` applies).
 */
export async function attachOccurrenceNames(payload: { items?: unknown[] }, ctx: CrudCtx): Promise<void> {
  const items = (payload.items ?? []) as OccurrenceListItem[]
  const scope = trustedScope(ctx)
  if (items.length === 0 || !scope) return
  const grants = await scopeContract.resolve(ctx)
  const [names, activities, substitutions, cancelRoles] = await Promise.all([
    nameMaps(ctx.container, scope, {
      groupIds: items.flatMap((item) => (item.groupId ? [item.groupId] : [])),
      sectionIds: [],
      placeIds: items.flatMap((item) => (item.placeId ? [item.placeId] : [])),
      personIds: items.flatMap((item) => (item.coachPersonId ? [item.coachPersonId] : [])),
    }),
    activityLabels(
      ctx.container,
      scope,
      items.flatMap((item) => (item.activityId ? [item.activityId] : [])),
    ),
    substituteForOf(
      ctx.container,
      scope,
      items.map((item) => ({ id: item.id, coachPersonId: item.coachPersonId })),
    ),
    cancelRolesOf(
      ctx.container,
      grants,
      items.flatMap((item) =>
        item.sectionId && item.groupId && item.activityId
          ? [{ id: item.id, ...scope, sectionId: item.sectionId, groupId: item.groupId, activityId: item.activityId }]
          : [],
      ),
    ),
  ])
  for (const item of items) {
    item.mayCancel = (cancelRoles.get(item.id) ?? null) !== null
    const substitution = substitutions.get(item.id)
    item.substituteForPersonId = substitution?.personId ?? null
    item.substituteForName = substitution?.name ?? null
    const activity = item.activityId ? activities.get(item.activityId) : undefined
    item.activityName = activity?.name ?? null
    item.activityType = activity?.type ?? null
    item.groupName = item.groupId ? (names.groups.get(item.groupId) ?? null) : null
    // REQ-A08: a typed venue names itself.
    item.placeName = item.placeId ? (names.places.get(item.placeId) ?? null) : (item.venue?.name ?? null)
    item.coachName = item.coachPersonId ? (names.persons.get(item.coachPersonId) ?? null) : null
  }
}

export const errorSchema = z.object({ error: z.string(), code: z.string().optional() }).loose()

/** One entry of the club's SZSP event type dictionary (SZSP copy view spec phase 2; #1021). */
export const szspEntrySchema = z.object({
  code: z.string(),
  label: z.string(),
  parentCode: z.string().nullable(),
  billable: z.boolean(),
  kind: z.enum(['training', 'match']),
  topic: z.string().nullable(),
  isActive: z.boolean(),
  position: z.number().int(),
})

const szspPairSchema = z.object({ type: z.string().nullable(), subtype: z.string().nullable() })

/** The SZSP facts of a school session for its edit forms (#1021); null for any other session. */
export const sessionSzspSchema = z
  .object({
    kind: z.string(),
    session: szspPairSchema.describe('The session’s own pair; null codes inherit'),
    series: szspPairSchema.describe('The series’ pair'),
    type: z
      .string()
      .nullable()
      .describe('The effective type: the session’s, else the series’, else the kind’s default'),
    subtype: z.string().nullable(),
    typeSource: z.enum(['session', 'series', 'default']).nullable(),
    billable: z.boolean().nullable(),
    warnings: z.array(z.enum(['match_as_training', 'over_two_hours', 'unknown_type'])),
    dictionary: z.array(szspEntrySchema),
  })
  .nullable()

export const conflictSchema = z.object({
  key: z.string().describe('The slot date of a series candidate, or the session id of a single session.'),
  startAt: z.string(),
  endAt: z.string(),
  kind: z.enum(['place', 'coach']),
  sessions: z.array(
    z.object({
      id: z.uuid(),
      activityId: z.uuid(),
      activityName: z.string().nullable(),
      groupId: z.uuid(),
      placeId: z.uuid().nullable().describe('Null for a session at a typed venue (REQ-A08).'),
      startAt: z.string(),
      endAt: z.string(),
    }),
  ),
  blocks: z.array(z.object({ id: z.string(), reason: z.string(), startAt: z.string(), endAt: z.string() })),
})

export const conflictErrorSchema = errorSchema.extend({ conflicts: z.array(conflictSchema).optional() })

export const updateResponseSchema = z.object({
  ok: z.literal(true),
  id: z.uuid(),
  updatedAt: z.string(),
  actingRole: z.string(),
})

export const activityListItemSchema = z.object({
  id: z.uuid(),
  sectionId: z.string().nullable(),
  sectionName: z.string().nullable().optional(),
  groupId: z.string().nullable(),
  groupName: z.string().nullable().optional(),
  groupKind: z.string().nullable().optional().describe('The kind of the group: `team` or `class_group` (#268).'),
  name: z.string().nullable(),
  type: z.string().nullable(),
  placeId: z.string().nullable().describe('The club place; null at a typed venue (REQ-A08).'),
  placeName: z.string().nullable().optional(),
  venue: venueResponseSchema,
  coachPersonId: z.string().nullable(),
  coachName: z.string().nullable().optional(),
  opponentExternalTeamId: z.string().nullable(),
  invitedExternalTeamIds: z.array(z.string()),
  recurrenceRule: z.string().nullable().describe('The stored RRULE subset text with an optional `EXDATE:` line.'),
  startsOn: z.string().nullable(),
  endsOn: z.string().nullable(),
  startTime: z.string().nullable(),
  endTime: z.string().nullable(),
  generatedUntil: z.string().nullable(),
  gatheringMinutesBefore: z
    .number()
    .int()
    .nullable()
    .describe('The default gathering time in minutes before the start.'),
  confirmByMinutesBefore: z
    .number()
    .int()
    .nullable()
    .describe('The default declaration deadline in minutes before the start (REQ-A07); only for a `confirm` kind.'),
  description: z.string().nullable().describe('Internal; never published.'),
  publicNotes: z
    .string()
    .nullable()
    .describe("The organiser's public notes of a one-off activity, shown on the public Events page (#1576)."),
  isActive: z.boolean(),
  isAway: z.boolean().describe('An away trip: its sessions count as trips in the coach units report (#96).'),
  clubEventId: z
    .uuid()
    .nullable()
    .describe(
      'The club event this one-off activity is a part of (club events spec DD-T01); null for any other activity.',
    ),
  clubEvent: clubEventRefSchema
    .optional()
    .describe('The club event this activity is a part of, with its name (#378); null for any other activity.'),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

export const occurrenceListItemSchema = z.object({
  id: z.uuid(),
  activityId: z.string().nullable(),
  activityName: z.string().nullable().optional(),
  activityType: z.string().nullable().optional(),
  groupId: z.string().nullable(),
  groupName: z.string().nullable().optional(),
  sectionId: z.string().nullable(),
  occurrenceDate: z.string().nullable(),
  startAt: z.string().nullable(),
  endAt: z.string().nullable(),
  gatheringMinutesBefore: z.number().int().nullable(),
  gatheringAt: z.string().nullable().describe('The gathering instant (start minus the offset), or null.'),
  confirmByMinutesBefore: z.number().int().nullable(),
  confirmBy: z
    .string()
    .nullable()
    .describe(
      'The declaration deadline (start minus the offset, REQ-A07), or null. In the member reads it is null unless the session is of a `confirm` kind.',
    ),
  deadlinePassed: z.boolean().describe('True from the deadline until the start (DD-A02).'),
  placeId: z.string().nullable().describe('The club place; null at a typed venue (REQ-A08).'),
  placeName: z.string().nullable().optional(),
  venue: venueResponseSchema,
  coachPersonId: z.string().nullable(),
  coachName: z.string().nullable().optional(),
  substituteForPersonId: z
    .string()
    .nullable()
    .optional()
    .describe('The session’s own coach when its current coach is a substitute (E06-S13), else null.'),
  substituteForName: z.string().nullable().optional(),
  mayCancel: z
    .boolean()
    .optional()
    .describe(
      'Whether the caller may cancel the session (#215): false when the club setting coach_may_cancel is off and the caller holds only a coach grant on it',
    ),
  status: z.string().nullable(),
  cancelReason: z.string().nullable(),
  isDetached: z.boolean(),
  needsReschedule: z.boolean(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

// --- Declarations, policies and calendars (#32) ---

/** `activities:attendance_policy` (class `AttendancePolicy`). */
export const ATTENDANCE_POLICY_ENTITY_ID = 'activities:attendance_policy'

function integer(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN
  return Number.isFinite(parsed) ? parsed : null
}

export function attendancePolicyListItem(row: Row) {
  return {
    id: String(row.id),
    scope: text(row.scope),
    groupId: text(row.group_id),
    activityType: text(row.activity_type),
    minorDeclarationMode: text(row.minor_declaration_mode),
    confirmTimeoutHours: integer(row.confirm_timeout_hours),
    defaultAfterTimeout: text(row.default_after_timeout),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

export type AttendancePolicyListItem = ReturnType<typeof attendancePolicyListItem> & { groupName?: string | null }

/** Adds the group name to the `group` policies the scope filter already admitted. */
export async function attachPolicyNames(payload: { items?: unknown[] }, ctx: CrudCtx): Promise<void> {
  const items = (payload.items ?? []) as AttendancePolicyListItem[]
  const scope = trustedScope(ctx)
  const groupIds = items.flatMap((item) => (item.groupId ? [item.groupId] : []))
  if (groupIds.length === 0 || !scope) return
  const names = await nameMaps(ctx.container, scope, { groupIds, sectionIds: [], placeIds: [], personIds: [] })
  for (const item of items) item.groupName = item.groupId ? (names.groups.get(item.groupId) ?? null) : null
}

export const attendancePolicyListItemSchema = z.object({
  id: z.uuid(),
  scope: z.string().nullable(),
  groupId: z.string().nullable(),
  groupName: z.string().nullable().optional(),
  activityType: z.string().nullable(),
  minorDeclarationMode: z.string().nullable(),
  confirmTimeoutHours: z.number().nullable(),
  defaultAfterTimeout: z.string().nullable(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

/** One declaration row as the action routes return it. */
export function attendanceView(row: Attendance) {
  return {
    id: row.id,
    occurrenceId: row.occurrenceId,
    personId: row.personId,
    declared: row.declared,
    declaredByPersonId: row.declaredByPersonId ?? null,
    declaredAt: row.declaredAt?.toISOString() ?? null,
    declarationStatus: row.declarationStatus,
    guardianDecidedAt: row.guardianDecidedAt?.toISOString() ?? null,
    pendingUntil: row.pendingUntil?.toISOString() ?? null,
    source: row.source,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export const attendanceViewSchema = z.object({
  id: z.uuid(),
  occurrenceId: z.uuid(),
  personId: z.uuid(),
  declared: z.enum(DECLARED_VALUES),
  declaredByPersonId: z.string().nullable(),
  declaredAt: z.string().nullable(),
  declarationStatus: z.enum(DECLARATION_STATUSES),
  guardianDecidedAt: z.string().nullable(),
  pendingUntil: z.string().nullable().describe('When a `pending_guardian` declaration takes the policy default'),
  source: z.enum(DECLARATION_SOURCES),
  updatedAt: z.string(),
  actingRole: z.string(),
  created: z.boolean().optional(),
})

const calendarDeclarationSchema = z.object({
  attendanceId: z.uuid(),
  declared: z.enum(DECLARED_VALUES),
  declarationStatus: z.enum(DECLARATION_STATUSES),
  declaredAt: z.string().nullable(),
  pendingUntil: z.string().nullable(),
  guardianDecidedAt: z.string().nullable(),
  absenceNoticeId: z
    .string()
    .nullable()
    .optional()
    .describe('The absence notice whose "no" this is (absence notices spec, #1420)'),
  updatedAt: z.string(),
})

const calendarPersonSchema = z.object({
  personId: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  declaration: calendarDeclarationSchema.nullable(),
  canDeclare: z.boolean(),
  needsGuardianConfirmation: z.boolean(),
  guardianOnly: z.boolean(),
  calledUp: z
    .boolean()
    .nullable()
    .optional()
    .describe(
      'Match call-up (#1927): true or false once a squad of a match, sparring or tournament was sent; null without a squad (the whole group is called up); absent in the calendar feed',
    ),
})

export const calendarEntrySchema = z.object({
  occurrence: occurrenceListItemSchema
    .omit({
      createdAt: true,
      gatheringMinutesBefore: true,
      confirmByMinutesBefore: true,
    })
    .extend({
      sectionName: z.string().nullable(),
      placeAddress: z.string().nullable(),
      placeGeoLat: z.number().nullable(),
      placeGeoLng: z.number().nullable(),
      placeExternal: z
        .boolean()
        .describe('A place outside the club’s own or a typed venue: the cards link its map (REQ-A13).'),
      isAway: z.boolean().describe('The activity is an away trip.'),
      score: scoreSchema,
      opponentName: z.string().nullable().describe('The opponent of a match or sparring (an external team).'),
      invitedTeamNames: z.array(z.string()).describe('The invited external teams of a tournament or another event.'),
      clubEvent: clubEventRefSchema,
      updatedAt: z.string(),
    }),
  declarationKind: z.enum(DECLARATION_KINDS).describe('The club setting for the activity type (D-026)'),
  declarationsOpen: z.boolean().describe('False once the session started, was cancelled or is done'),
  persons: z.array(calendarPersonSchema).describe('The caller (as=self) or the concerned wards (as=guardian)'),
  summary: z
    .object({
      kind: z.enum(DECLARATION_KINDS),
      expected: z.number(),
      absent: z.number(),
      confirmed: z.number(),
      declined: z.number(),
      unanswered: z.number(),
    })
    .optional()
    .describe('Staff perspectives only'),
  calledUpChildren: z
    .array(z.object({ personId: z.uuid(), firstName: z.string(), lastName: z.string() }))
    .optional()
    .describe('as=guardian under show_called_up_children = consented: other children whose guardian consented'),
  mayCancel: z
    .boolean()
    .optional()
    .describe(
      'GET /calendar/{id}?as=coach|coordinator: false when the club setting coach_may_cancel is off and the caller holds only a coach grant on the session',
    ),
  mayEdit: z
    .boolean()
    .optional()
    .describe('GET /calendar/{id}?as=coach|coordinator: the caller may edit the planned session'),
  seriesSession: z
    .boolean()
    .optional()
    .describe(
      'GET /calendar/{id}?as=coach|coordinator: the session belongs to a series, so a move keeps it at a club place and leaves the series as it is (D-049)',
    ),
  mayTakeOver: z
    .boolean()
    .optional()
    .describe(
      'GET /calendar/{id}?as=coach|coordinator: a coach or assistant of the group may take over the session without a coach',
    ),
  mayAssign: z
    .boolean()
    .optional()
    .describe(
      'GET /calendar/{id}?as=coach|coordinator: the caller (a coordinator of the section or the club administrator) may assign a substitute or change the coach of the planned session',
    ),
  mayScore: z.boolean().optional().describe('GET /calendar/{id}?as=coach: a started match or sparring takes a score'),
  substitutions: substitutionHistorySchema.optional().describe('GET /calendar/{id}?as=coach: the substitution history'),
  closedBy: closedBySchema.optional(),
  mayCorrectCoach: z
    .boolean()
    .optional()
    .describe(
      'GET /calendar/{id}?as=coach|coordinator: the caller (a coordinator of the section or the club administrator) may correct the coach of the done session; its month is the club’s current or previous one (#1582)',
    ),
})

/** `GET`, `PUT /api/activities/occurrences/{id}/squad` (match call-up spec, #1927): the session's squad. */
export const squadReadSchema = z.object({
  squad: z
    .object({
      personIds: z.array(z.uuid()).describe('The called-up participants'),
      sentAt: z.string(),
      sentBy: z.object({ name: z.string().nullable() }).describe('The last sender; no name for one without a person'),
      updatedAt: z.string().describe('The version a change sends back'),
    })
    .nullable()
    .describe('null while no squad was sent: the whole group is called up'),
  allowed: z.boolean().describe('The session is a match, a sparring or a tournament'),
  closed: z.boolean().describe('The session started or is not planned: the squad can no longer change'),
  lastSquad: z
    .object({
      occurrenceId: z.uuid().describe('The earlier session of the same group the squad was sent for'),
      startAt: z.string().describe('That session\u2019s start'),
      personIds: z
        .array(z.uuid())
        .describe('Its members who are participants of this session\u2019s group on its date'),
      leftOut: z.number().int().describe('Its members who are not (left the group): the copy leaves them out'),
    })
    .nullable()
    .describe(
      'The group\u2019s last sent squad before this session, to copy into the picker (#2057); null when there is none or the squad can no longer change',
    ),
})

/** `GET`, `PUT /api/activities/occurrences/{id}/attendance` (#33): the coach's attendance list. */
export const attendanceListSchema = z.object({
  occurrence: calendarEntrySchema.shape.occurrence,
  declarationKind: z.enum(DECLARATION_KINDS).describe('The club setting for the activity type (D-026)'),
  summary: calendarEntrySchema.shape.summary.unwrap().extend({
    excused: z
      .number()
      .int()
      .optional()
      .describe(
        'Participants with a final "no" declared before the start, not marked present (absence notices, #1420)',
      ),
  }),
  unansweredCount: z
    .number()
    .int()
    .describe('`confirm`: the participants who have not answered (REQ-A07); listed first once the deadline is reached'),
  checkOff: z
    .enum(['open', 'not_started', 'not_planned'])
    .describe(
      '`open` from 30 minutes before the start until the session is closed (DD-A13); `not_planned` when cancelled or done',
    ),
  checkOffOpensAt: z.string().describe('The instant the check-off opens: 30 minutes before the start'),
  actingRole: z.string().describe('The role the caller checks off in'),
  mayCancel: z
    .boolean()
    .describe('False when the club setting coach_may_cancel is off and the caller holds only a coach grant (#199)'),
  closedBy: closedBySchema,
  familyReminder: z
    .object({
      sentAt: z.string().nullable().describe('When a coach reminded the unanswered families of the session (#2101)'),
      offered: z
        .boolean()
        .describe(
          'The list offers "Remind who has not answered": a planned `confirm` session before its start, not reminded yet, with somebody unanswered',
        ),
    })
    .describe('POST /occurrences/{id}/remind-unanswered: once per session'),
  timeZone: z.string(),
  rows: z.array(
    z.object({
      personId: z.uuid(),
      firstName: z.string().nullable(),
      lastName: z.string().nullable(),
      onRoster: z.boolean().describe('A participant of the group on the session date'),
      declared: z.enum(DECLARED_VALUES).nullable(),
      declarationStatus: z.enum(DECLARATION_STATUSES).nullable(),
      expectation: z.enum(['expected', 'absent', 'confirmed', 'declined', 'unanswered']),
      actual: z.enum(ACTUAL_ATTENDANCE).nullable(),
      markedByPersonId: z.string().nullable(),
      markedByName: z.string().nullable(),
      markedAsRole: z.string().nullable(),
      consentFlags: z
        .object({ image: z.boolean(), trips: z.boolean() })
        .optional()
        .describe(
          'The coach of the session only (people life-cycle spec REQ-L10): whether the image and trip consents are given today',
        ),
      excused: z
        .boolean()
        .optional()
        .describe('A final "no" declared before the start, not marked present (absence notices spec REQ-AN06, #1420)'),
      absenceNotice: z
        .object({
          id: z.uuid(),
          category: z.enum(ABSENCE_CATEGORIES).nullable(),
          endsOn: z.string().nullable(),
          expectedReturnOn: z.string().nullable(),
          hasNote: z.boolean(),
        })
        .optional()
        .describe('The absence notice whose "no" the row holds (never the note; read it from the notice)'),
    }),
  ),
})

// --- Absence notices (absence notices spec, #1420) ---

export const absenceNoticeViewSchema = z.object({
  id: z.uuid(),
  personId: z.uuid(),
  personName: z.string().nullable(),
  reportedAs: z.enum(ABSENCE_REPORTED_AS),
  reportedByPersonId: z.string().nullable(),
  reportedByName: z.string().nullable(),
  kind: z.enum(ABSENCE_NOTICE_KINDS),
  occurrenceId: z.string().nullable(),
  startsOn: z.string().describe('`YYYY-MM-DD`, club zone'),
  endsOn: z.string().nullable().describe('`YYYY-MM-DD`; null for an open notice'),
  expectedReturnOn: z.string().nullable(),
  category: z.enum(ABSENCE_CATEGORIES).nullable(),
  hasNote: z.boolean(),
  status: z.enum(ABSENCE_NOTICE_STATUSES),
  open: z.boolean().describe('Active and not past its end on the club’s today'),
  upcomingSessions: z
    .number()
    .int()
    .describe('Planned sessions of the next 14 days whose "no" the notice holds (0 for a closed notice)'),
  closedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string().describe('The version an update, end or withdrawal sends back'),
})

export const absenceNoticeDetailSchema = absenceNoticeViewSchema.extend({
  note: z.string().nullable(),
  closeReason: z.string().nullable(),
})

export const absenceNoticePageSchema = z.object({
  items: z.array(absenceNoticeViewSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  totalPages: z.number().int(),
})

export const absenceNoticeWriteResultSchema = z.object({
  id: z.uuid(),
  status: z.enum(ABSENCE_NOTICE_STATUSES),
  updatedAt: z.string(),
  coveredSessions: z.array(z.uuid()).describe('The sessions whose "no" the notice holds after the write'),
  skippedStarted: z.number().int().describe('Sessions in the range that had already started'),
})

export const absenceNoticePreviewSchema = z.object({
  startsOn: z.string(),
  endsOn: z.string().nullable(),
  sessions: z.array(
    z.object({
      id: z.uuid(),
      startAt: z.string(),
      occurrenceDate: z.string(),
      groupId: z.uuid(),
      groupName: z.string().nullable(),
    }),
  ),
  skippedStarted: z.number().int(),
})

/** A cover request as its reader sees it (#1581, coach substitutions spec *API* rows). */
export const coverRequestItemSchema = z.object({
  id: z.uuid(),
  occurrenceId: z.uuid(),
  status: z.enum(COVER_REQUEST_STATUSES),
  note: z
    .string()
    .nullable()
    .describe('The requester’s note to colleagues (decrypted; only for a reader of the request)'),
  requestedByPersonId: z.uuid(),
  requestedByName: z.string().nullable(),
  acceptedByPersonId: z.uuid().nullable(),
  acceptedByName: z.string().nullable(),
  acceptedAt: z.string().nullable(),
  decidedAt: z.string().nullable(),
  role: z
    .enum(['requester', 'acceptor', 'confirmer', 'candidate'])
    .describe('How the caller reads it: their own request, one they accepted, one they confirm, or an offer'),
  rule: z.enum(COVER_CONFIRMATION_RULES).describe('The club setting cover_confirmation'),
  deadline: z.string().describe('Two hours before the start: the job settles the request then'),
  createdAt: z.string(),
  updatedAt: z.string().describe('The version a decision sends back'),
  occurrence: z.object({
    id: z.uuid(),
    status: z.string(),
    activityName: z.string().nullable(),
    groupName: z.string().nullable(),
    sectionName: z.string().nullable(),
    placeName: z.string().nullable(),
    occurrenceDate: z.string(),
    startAt: z.string(),
    endAt: z.string(),
  }),
})

export const coverRequestPageSchema = z.object({
  items: z.array(coverRequestItemSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  totalPages: z.number().int(),
})

export const coverRequestWriteResultSchema = z.object({
  ok: z.literal(true),
  id: z.uuid(),
  occurrenceId: z.uuid(),
  status: z.enum(COVER_REQUEST_STATUSES),
  acceptedByPersonId: z.uuid().nullable(),
  coachPersonId: z.uuid().nullable().describe('The session’s coach after the write'),
  substitutionEntryId: z.uuid().nullable().describe('The history entry a confirmation wrote'),
  updatedAt: z.string(),
  actingRole: z.string(),
})
