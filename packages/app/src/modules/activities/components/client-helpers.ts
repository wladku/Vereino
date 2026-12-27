// Client-side helpers shared by the `activities` backend pages: row types as the API returns them, links, option
// loaders for the selectors, wall-time and date formatting, the schedule summary of a rule and the reading of coded API
// errors (the 409 conflict list, the 422 codes mapped to form fields). Authorization stays on the routes and commands.
import type { SzspEntry } from '../lib/szsp-dictionary'
import type { SessionSzspView } from './SzspSessionCard'
import type { DataTableProps } from '@open-mercato/ui/backend/DataTable'
import type { CrudFieldOption } from '@open-mercato/ui/backend/CrudForm'
import type { StatusBadgeVariant } from '@open-mercato/ui/primitives/status-badge'
import { fetchCrudList } from '@open-mercato/ui/backend/utils/crud'
import { useQuery } from '@tanstack/react-query'
import { apiCall, readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import type { useT } from '@open-mercato/shared/lib/i18n/context'
import { Recurrence, WEEKDAYS, errorCodeOf, type Weekday } from '@vereino/core'
import { ACTIVITY_RECURRENCE, type GroupKindLike } from '../lib/activities-rules'

export type Translate = ReturnType<typeof useT>

/**
 * The request init for a read whose page renders its own 403 state ("denied", "not your session"): without it the
 * platform `apiFetch` throws `ForbiddenError` on every 403 before the caller's `status === 403` branch runs (lesson
 * `apifetch-403-throws-before-page-branch`).
 */
export const OWN_FORBIDDEN_STATE: RequestInit = { headers: { 'x-om-forbidden-redirect': '0' } }

/** The column definitions `DataTable` takes for rows of type `T`. */
export type TableColumns<T extends object> = DataTableProps<T>['columns']

export const ACTIVITIES_HREF = '/backend/activities/activities'
export const OCCURRENCES_HREF = '/backend/activities/occurrences'
export const EVENTS_CREATE_HREF = '/backend/activities/events/create'
/** The club's places (`club_core`), linked from the wizard when the club has no bookable place (#268). */
export const PLACES_HREF = '/backend/club/places'

export const activityHref = (id: string) => `${ACTIVITIES_HREF}/${encodeURIComponent(id)}`
export const occurrenceHref = (id: string) => `${OCCURRENCES_HREF}/${encodeURIComponent(id)}`

export type ActivityRow = {
  id: string
  sectionId: string | null
  sectionName?: string | null
  groupId: string | null
  groupName?: string | null
  /** The group's kind (`team` / `class_group`); a class group's training reads "Classes" (#268). */
  groupKind?: string | null
  name: string | null
  type: string | null
  placeId: string | null
  placeName?: string | null
  /** The typed venue (REQ-A08), or null at a club place. */
  venue?: { name: string; address: string } | null
  coachPersonId: string | null
  coachName?: string | null
  opponentExternalTeamId: string | null
  invitedExternalTeamIds: string[]
  recurrenceRule: string | null
  startsOn: string | null
  endsOn: string | null
  startTime: string | null
  endTime: string | null
  generatedUntil: string | null
  /** The default gathering time of the sessions in minutes before the start (DD-43). */
  gatheringMinutesBefore: number | null
  /** The default declaration deadline of the sessions in minutes before the start (REQ-A07). */
  confirmByMinutesBefore?: number | null
  description: string | null
  /** The organiser's public notes of a one-off activity, shown on the public Events page (#1576). */
  publicNotes?: string | null
  isActive: boolean
  /** An away trip (#96). */
  isAway: boolean
  /** The club event this one-off activity is a part of (club events spec DD-T01), or null. */
  clubEventId?: string | null
  /** Its name, for "Part of {event}" (#378). */
  clubEvent?: ClubEventRef | null
  createdAt: string | null
  updatedAt: string | null
}

/** `GET /api/activities/activities/{id}`: the activity with the role the caller reads it as. */
export type ActivityDetail = ActivityRow & {
  actingRole: string
  /** The series' SZSP pair and the club's dictionary when its group is a team of the certified school (#1021). */
  szspEventType?: string | null
  szspEventSubtype?: string | null
  szspDictionary?: SzspEntry[] | null
}

/** The club event a part's activity or session belongs to (club events spec REQ-T03). */
export type ClubEventRef = { id: string; name: string; publicPath: string | null }

/** The club event record in the panel (B-T3, #378). */
export const clubEventRecordHref = (id: string) => `/backend/activities/club-events/${encodeURIComponent(id)}`

export type OccurrenceRow = {
  id: string
  activityId: string | null
  activityName?: string | null
  activityType?: string | null
  groupId: string | null
  groupName?: string | null
  sectionId: string | null
  occurrenceDate: string | null
  startAt: string | null
  endAt: string | null
  /** The session's gathering instant (DD-43), or null. */
  gatheringAt: string | null
  gatheringMinutesBefore: number | null
  /** The session's declaration deadline (REQ-A07), or null; it has effect only for a `confirm` kind. */
  confirmBy?: string | null
  /** True from the deadline until the start (DD-A02). */
  deadlinePassed?: boolean
  placeId: string | null
  placeName?: string | null
  /** The typed venue (REQ-A08), or null at a club place. */
  venue?: { name: string; address: string } | null
  coachPersonId: string | null
  coachName?: string | null
  /** The session's own coach when the current coach is a substitute (E06-S13 #95), else null. */
  substituteForPersonId?: string | null
  substituteForName?: string | null
  /** Whether the caller may cancel the session (#215; `coach_may_cancel` may forbid a coach). */
  mayCancel?: boolean
  status: string | null
  cancelReason: string | null
  isDetached: boolean
  needsReschedule: boolean
  createdAt: string | null
  updatedAt: string | null
}

/** One entry of a session's substitution history (E06-S13 #95), oldest first. */
export type SubstitutionHistoryEntry = {
  id: string
  kind: 'absence_reported' | 'substitute_assigned' | 'coach_restored' | 'coach_corrected'
  previousCoachName: string | null
  newCoachName: string | null
  reason: string | null
  decidedByName: string | null
  actingRole: string
  createdAt: string
}

/** `GET /api/activities/occurrences/{id}`. */
export type OccurrenceDetail = OccurrenceRow & {
  /** The PZPN type of a school session (#1021); null or absent for any other session. */
  szsp?: SessionSzspView | null
  sectionName: string | null
  opponentName: string | null
  invitedTeamNames: string[]
  activityRecurring: boolean
  substitutions: SubstitutionHistoryEntry[]
  actingRole: string
  /** The place's address and coordinates for the map link (#268). */
  placeAddress?: string | null
  placeGeoLat?: number | null
  placeGeoLng?: number | null
  /** The caller may restore the cancelled session (the club administrator, before its end; #268). */
  mayRestore?: boolean
  /** The caller may reopen the done session with a reason (the club administrator; AC-G02, #588). */
  mayReopen?: boolean
  /** The caller may correct the done session's coach in the open month (coordinator or administrator; #1582). */
  mayCorrectCoach?: boolean
  /** Who closed the session and when (#1582), or null. */
  closedBy?: { personId: string | null; name: string | null; at: string } | null
  /** The activity is an away trip (REQ-A15: the club's team is `away` in the score). */
  isAway?: boolean
  /** The recorded score of a match or sparring (REQ-A15), or null. */
  score?: { home: number; away: number; note: string | null } | null
  /** The club event of a part session (club events spec REQ-T03), or null. */
  clubEvent?: ClubEventRef | null
  /** The caller may record the score: a started match or sparring (REQ-A15, #272). */
  mayScore?: boolean
}

/** One entry of the 409 `conflicts` list and of a preview item's `conflicts`. */
export type ScheduleConflict = {
  key: string
  startAt: string
  endAt: string
  kind: 'place' | 'coach'
  sessions: Array<{
    id: string
    activityId: string
    activityName: string | null
    groupId: string
    placeId: string
    startAt: string
    endAt: string
  }>
  blocks: Array<{ id: string; reason: string; startAt: string; endAt: string }>
}

export type PreviewItem = {
  date: string
  startAt: string
  endAt: string
  existingId: string | null
  conflicts: ScheduleConflict[]
}

/** `POST /api/activities/activities/preview`. */
export type PreviewResult = {
  items: PreviewItem[]
  total: number
  conflictCount: number
  generatedUntil: string | null
  horizonEnd: string
  providerFailed: boolean
}

type GroupOptionRow = {
  id: string
  name: string | null
  kind?: string | null
  isActive?: boolean
  sectionName?: string | null
  sectionDiscipline?: string | null
}
type NamedRow = { id: string; name: string | null }
type PlaceOptionRow = { id: string; name: string; parentName: string | null; isLeaf: boolean; isExternal?: boolean }
type ExternalTeamOptionRow = { id: string; name: string | null; clubName: string | null }
type PersonOptionRow = { id: string; firstName: string | null; lastName: string | null; birthDate: string | null }

/** A trimmed text field value, or null when blank (explicit clearing, S6.3). */
export function textOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export function personName(person: { firstName?: string | null; lastName?: string | null } | null | undefined): string {
  return [person?.firstName, person?.lastName].filter(Boolean).join(' ')
}

const pad = (value: number) => String(value).padStart(2, '0')

function localDateOf(date: Date): string {
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function parseInstant(iso: string | null | undefined): Date | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

/** The local calendar date of an instant (`YYYY-MM-DD`), or '' when there is none. */
export function instantDate(iso: string | null | undefined): string {
  const date = parseInstant(iso)
  return date ? localDateOf(date) : ''
}

/** The local 24-hour wall time of an instant (`HH:mm`), or '' when there is none. */
export function instantTime(iso: string | null | undefined): string {
  const date = parseInstant(iso)
  return date ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : ''
}

/** A local date and wall time as an ISO instant with offset, or null when either is missing or invalid. */
export function toInstant(date: unknown, time: unknown): string | null {
  if (typeof date !== 'string' || typeof time !== 'string') return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null
  const value = new Date(`${date}T${time}:00`)
  return Number.isNaN(value.getTime()) ? null : value.toISOString()
}

/** The weekday of a calendar date (`YYYY-MM-DD`), as an RFC 5545 code. */
export function weekdayOfDate(date: string): Weekday | null {
  const parsed = new Date(`${date}T12:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return null
  return WEEKDAYS[(parsed.getUTCDay() + 6) % 7] ?? null
}

/** "Tue 2027-01-05" — the slot date with its short weekday name. */
export function dateLabel(t: Translate, date: string | null | undefined): string {
  if (!date) return t('activities.common.empty')
  const day = weekdayOfDate(date)
  return day ? `${t(`activities.weekdays.short.${day}`)} ${date}` : date
}

/** "17:00–18:30" from two instants. */
export function timeRangeOfInstants(startAt: string | null | undefined, endAt: string | null | undefined): string {
  const start = instantTime(startAt)
  const end = instantTime(endAt)
  return start && end ? `${start}–${end}` : start || end
}

export function typeLabel(t: Translate, type: string | null | undefined): string {
  return type ? t(`activities.types.${type}`) : t('activities.common.empty')
}

export function statusLabel(t: Translate, status: string | null | undefined): string {
  return status ? t(`activities.occurrences.status.${status}`) : t('activities.common.empty')
}

const STATUS_VARIANTS: Record<string, StatusBadgeVariant> = {
  planned: 'info',
  done: 'success',
  cancelled: 'error',
}

export function statusVariant(status: string | null | undefined): StatusBadgeVariant {
  return (status ? STATUS_VARIANTS[status] : undefined) ?? 'neutral'
}

/**
 * The schedule of an activity in one line: "Tue, Thu 17:00–18:30", "every 2 weeks: Tue 17:00–18:30", "Every day
 * 09:00–15:00" (DD-AD10) or "One-off 2027-01-05, 17:00–18:30". A rule the client cannot read is shown as "Custom
 * rule".
 */
export function scheduleSummary(
  t: Translate,
  row: Pick<ActivityRow, 'recurrenceRule' | 'startsOn' | 'startTime' | 'endTime'>,
): string {
  const times = row.startTime && row.endTime ? `${row.startTime}–${row.endTime}` : ''
  if (!row.recurrenceRule) {
    return t('activities.schedule.oneOff', { date: row.startsOn ?? '', time: times })
  }
  const parsed = Recurrence.parse(row.recurrenceRule, [], ACTIVITY_RECURRENCE)
  if (!parsed.ok) return t('activities.schedule.custom')
  if (parsed.value.freq === 'DAILY') return t('activities.schedule.daily', { time: times })
  const days = parsed.value.byDay.map((day) => t(`activities.weekdays.short.${day}`)).join(', ')
  return parsed.value.interval > 1
    ? t('activities.schedule.everyNWeeks', { n: parsed.value.interval, days, time: times })
    : t('activities.schedule.weekly', { days, time: times })
}

/**
 * The rule column of the activities list (B-13, #268): the schedule and, for a series, its last day —
 * "Tue, Thu 17:00–18:30 · until 2027-06-30".
 */
export function ruleSummary(
  t: Translate,
  row: Pick<ActivityRow, 'recurrenceRule' | 'startsOn' | 'endsOn' | 'startTime' | 'endTime'>,
): string {
  const schedule = scheduleSummary(t, row)
  return row.recurrenceRule && row.endsOn
    ? schedule + ' · ' + t('activities.schedule.until', { date: row.endsOn })
    : schedule
}

// --- Option sources ---

/** The groups of the caller's scope (`GET /api/groups/groups`), active ones only for a new activity. */
export async function groupOptions(activeOnly: boolean): Promise<CrudFieldOption[]> {
  const data = await fetchCrudList<GroupOptionRow>('groups/groups', {
    pageSize: 100,
    sortField: 'name',
    sortDir: 'asc',
    ...(activeOnly ? { isActive: 'true' } : {}),
  })
  return data.items.map((item) => ({ value: item.id, label: item.name ?? item.id }))
}

/** A group's kind and its section's discipline, which decide the activity types a form offers (#93, REQ-AD07). */
export type GroupTypeFacts = { kind: GroupKindLike; discipline: string | null }

/**
 * The group options with each group's kind (`team` / `class_group`) and section discipline, which decide the activity
 * types (#93; any-discipline spec REQ-AD07), labelled "Name (Section)" (README B-14, #268).
 */
export async function groupKindOptions(
  activeOnly: boolean,
): Promise<{ options: CrudFieldOption[]; kinds: Record<string, GroupTypeFacts> }> {
  const data = await fetchCrudList<GroupOptionRow>('groups/groups', {
    pageSize: 100,
    sortField: 'name',
    sortDir: 'asc',
    ...(activeOnly ? { isActive: 'true' } : {}),
  })
  const kinds: Record<string, GroupTypeFacts> = {}
  for (const item of data.items) {
    if (item.kind === 'team' || item.kind === 'class_group') {
      kinds[item.id] = { kind: item.kind, discipline: item.sectionDiscipline ?? null }
    }
  }
  return {
    options: data.items.map((item) => {
      const name = item.name ?? item.id
      return { value: item.id, label: item.sectionName ? `${name} (${item.sectionName})` : name }
    }),
    kinds,
  }
}

export async function sectionOptions(): Promise<CrudFieldOption[]> {
  const data = await fetchCrudList<NamedRow>('club_core/sections', { pageSize: 100, sortField: 'name', sortDir: 'asc' })
  return data.items.map((item) => ({ value: item.id, label: item.name ?? item.id }))
}

/**
 * Bookable places only (sessions point to a leaf), labelled "Parent › Name". `ownOnly` leaves out the venues outside the
 * club (the activity wizard, #268: a series is planned on the club's own places).
 */
export async function placeOptions(options: { ownOnly?: boolean } = {}): Promise<CrudFieldOption[]> {
  const data = await readApiResultOrThrow<{ items?: PlaceOptionRow[] }>('/api/club_core/options/places')
  return (data.items ?? [])
    .filter((item) => item.isLeaf && !(options.ownOnly && item.isExternal))
    .map((item) => ({ value: item.id, label: item.parentName ? `${item.parentName} › ${item.name}` : item.name }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

export async function externalTeamOptions(): Promise<CrudFieldOption[]> {
  const data = await fetchCrudList<ExternalTeamOptionRow>('groups/external-teams', {
    pageSize: 100,
    sortField: 'name',
    sortDir: 'asc',
  })
  return data.items.map((item) => ({
    value: item.id,
    label: item.clubName ? `${item.name ?? item.id} (${item.clubName})` : (item.name ?? item.id),
  }))
}

/** The person picker of the coach field: the same source as the groups roster picker (search by last name). */
export async function personOptions(query?: string): Promise<CrudFieldOption[]> {
  const params = new URLSearchParams({ pageSize: '50' })
  if (query?.trim()) params.set('lastName', query.trim())
  const data = await readApiResultOrThrow<{ items?: PersonOptionRow[] }>(`/api/people/persons?${params.toString()}`)
  return (data.items ?? []).map((person) => ({ value: person.id, label: personName(person) || person.id }))
}

/** The option value the coach picker uses for "No coach"; the request body sends `null` for it. */
/** The club's declaration kind per activity type (`GET /api/activities/events/options`, D-026). */
export type DeclarationKinds = Record<string, 'absence_only' | 'confirm'>

export const DECLARATION_KINDS_QUERY_KEY = ['activities-declaration-kinds']

/** The club's declaration kinds for the forms' deadline field (REQ-A07); null while loading or when unreadable. */
export function useDeclarationKinds(): DeclarationKinds | null {
  const query = useQuery({
    queryKey: DECLARATION_KINDS_QUERY_KEY,
    queryFn: async (): Promise<DeclarationKinds | null> => {
      const call = await apiCall<{ declarationKinds?: DeclarationKinds }>(
        '/api/activities/events/options',
        OWN_FORBIDDEN_STATE,
      )
      return call.ok ? (call.result?.declarationKinds ?? null) : null
    },
    staleTime: 60_000,
  })
  return query.data ?? null
}

/**
 * Whether a form offers the declaration deadline for an activity type (REQ-A07): only a `confirm` kind takes one;
 * while the kinds are unknown the field stays offered, since the server ignores it for any other kind.
 */
export function takesDeadline(kinds: DeclarationKinds | null, type: unknown): boolean {
  if (!kinds || typeof type !== 'string' || !type) return true
  return kinds[type] !== 'absence_only'
}

/** The largest deadline offset the forms take, in hours (14 days, REQ-A07); one definition in the rules. */
export { MAX_CONFIRM_BY_HOURS } from '../lib/activities-rules'

export const NO_COACH = 'none'

type CoachOptionRow = { id: string; name: string }

/**
 * The coach picker of the activity wizard (README B-14, #93): "No coach" first, then the persons with an active coach
 * or assistant role (`GET /api/activities/options/coaches`), narrowed by what the planner types.
 */
export async function coachOptions(t: Translate, query?: string): Promise<CrudFieldOption[]> {
  const params = new URLSearchParams()
  if (query?.trim()) params.set('search', query.trim())
  const suffix = params.size > 0 ? `?${params.toString()}` : ''
  const data = await readApiResultOrThrow<{ items?: CoachOptionRow[] }>(`/api/activities/options/coaches${suffix}`)
  return [
    { value: NO_COACH, label: t('activities.fields.coach.none') },
    ...(data.items ?? []).map((person) => ({ value: person.id, label: person.name })),
  ]
}

const tolerantLoaders = new WeakMap<() => Promise<CrudFieldOption[]>, () => Promise<CrudFieldOption[]>>()

/** An option loader that answers an empty list when the source is not readable (the field then shows no options). */
// Open Mercato 0.11.0 `CrudForm` keeps a field's loaded options only while its `loadOptions` is the function it loaded
// them with, so the wrapper of one loader is made once and reused across renders (#1930).
export function tolerant(load: () => Promise<CrudFieldOption[]>): () => Promise<CrudFieldOption[]> {
  const known = tolerantLoaders.get(load)
  if (known) return known
  const wrapped = async () => {
    try {
      return await load()
    } catch {
      return []
    }
  }
  tolerantLoaders.set(load, wrapped)
  return wrapped
}

// --- Coded API errors ---

type CodedError = { status?: unknown; code?: unknown; conflicts?: unknown; field?: unknown }

export function errorStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null
  const status = (error as CodedError).status
  return typeof status === 'number' ? status : null
}

/** The `conflicts` list of a 409 `occurrence_place_conflict` / `occurrence_coach_conflict`, or null. */
export function scheduleConflictsOf(error: unknown): ScheduleConflict[] | null {
  const code = errorCodeOf(error)
  if (code !== 'occurrence_place_conflict' && code !== 'occurrence_coach_conflict') return null
  const conflicts = (error as CodedError).conflicts
  return Array.isArray(conflicts) ? (conflicts as ScheduleConflict[]) : []
}

const FIELD_OF_CODE = new Map<string, string>([
  // The organiser's public notes (#1576).
  ['public_notes_too_long', 'publicNotes'],
  ['public_notes_requires_one_off', 'publicNotes'],
  ['recurrence_unsupported', 'recurrence'],
  ['recurrence_invalid', 'recurrence'],
  ['daily_too_long', 'recurrence'],
  ['activity_no_sessions', 'recurrence'],
  ['activity_times_inverted', 'endTime'],
  ['activity_dates_inverted', 'until'],
  ['activity_type_requires_team', 'type'],
  ['event_type_not_allowed', 'type'],
  ['activity_group_inactive', 'groupId'],
  ['place_not_bookable', 'placeId'],
  // The 409 of a one-off event outside the place's opening hours (REQ-R19, #288).
  ['event_place_closed', 'startTime'],
  ['occurrence_gathering_after_start', 'gatheringTime'],
  ['occurrence_gathering_too_early', 'gatheringTime'],
  // REQ-A07: the move dialog's deadline fields (the series and event forms show the message above the form).
  ['occurrence_confirm_by_after_start', 'confirmByDate'],
  ['occurrence_confirm_by_too_early', 'confirmByDate'],
  ['occurrence_confirm_by_in_past', 'confirmByDate'],
])

/** The `field` an `activities_reference_invalid` names, as a form field id. */
const REFERENCE_FIELDS = new Map<string, string>([
  ['groupId', 'groupId'],
  ['placeId', 'placeId'],
  ['coachPersonId', 'coachPersonId'],
  ['externalTeamIds', 'invitedExternalTeamIds'],
])

/** The form field a coded 422 belongs to, so the form shows the message next to it; null when none. */
export function fieldOfError(error: unknown): string | null {
  const code = errorCodeOf(error)
  if (!code) return null
  if (code === 'activities_reference_invalid') {
    const field = (error as CodedError).field
    return typeof field === 'string' ? (REFERENCE_FIELDS.get(field) ?? null) : null
  }
  return FIELD_OF_CODE.get(code) ?? null
}

// --- Declaration policies (#32) ---

export const POLICIES_HREF = '/backend/activities/policies'
export const CLUB_SETTINGS_HREF = '/backend/club/settings'

export const policyEditHref = (id: string) => `${POLICIES_HREF}/${encodeURIComponent(id)}/edit`

/** One row of `GET /api/activities/attendance-policies`. */
export type PolicyRow = {
  id: string
  scope: string | null
  groupId: string | null
  groupName?: string | null
  activityType: string | null
  minorDeclarationMode: string | null
  confirmTimeoutHours: number | null
  defaultAfterTimeout: string | null
  createdAt: string | null
  updatedAt: string | null
}

/** "Club", "Group: U-12", "Away trip" or "Activity type: Match". */
export function policyScopeLabel(t: Translate, row: Pick<PolicyRow, 'scope' | 'groupName' | 'activityType'>): string {
  if (row.scope === 'group') {
    return t('activities.policies.scope.group.label', { name: row.groupName ?? t('activities.common.empty') })
  }
  if (row.scope === 'activity_type') {
    return t('activities.policies.scope.activity_type.label', { type: typeLabel(t, row.activityType) })
  }
  if (row.scope === 'club' || row.scope === 'away_trip') return t(`activities.policies.scope.${row.scope}`)
  return t('activities.common.empty')
}

export function declarationModeLabel(t: Translate, mode: string | null | undefined): string {
  return mode ? t(`activities.policies.mode.${mode}`) : t('activities.common.empty')
}

export function timeoutDefaultLabel(t: Translate, value: string | null | undefined): string {
  return value ? t(`activities.policies.afterTimeout.${value}`) : t('activities.common.empty')
}

const POLICY_FIELD_OF_CODE = new Map<string, string>([
  ['attendance_policy_duplicate', 'scope'],
  ['attendance_policy_scope_invalid', 'scope'],
])

/** The policy form field a coded 409/422 belongs to (an unknown group lands on `groupId` through `fieldOfError`). */
export function policyFieldOfError(error: unknown): string | null {
  const code = errorCodeOf(error)
  return (code ? POLICY_FIELD_OF_CODE.get(code) : undefined) ?? fieldOfError(error)
}

// --- Declaration policies list columns (REQ-A06, B-17) ---

/** The policy's scope kind: "Club", "Group", "Activity type" or "Away trip" (the list's "Scope" column). */
export function policyScopeKindLabel(t: Translate, scope: string | null | undefined): string {
  return scope ? t(`activities.policies.scope.${scope}`) : t('activities.common.empty')
}

/** What the policy applies to: the group name or the activity type; a dash for the club and away trips. */
export function policyTargetLabel(t: Translate, row: Pick<PolicyRow, 'scope' | 'groupName' | 'activityType'>): string {
  if (row.scope === 'group') return row.groupName ?? t('activities.common.empty')
  if (row.scope === 'activity_type') return typeLabel(t, row.activityType)
  return t('activities.common.empty')
}

/** The confirmation limit as "24 h", or a dash without one. */
export function policyTimeoutLabel(t: Translate, hours: number | null | undefined): string {
  return typeof hours === 'number' ? t('activities.policies.hours', { count: hours }) : t('activities.common.empty')
}
