// The HTTP side of the coordinator's applications pages (sign-up form spec M-J1, M-J2, M-J3, B-J1; #799): the member
// profile (`GET /api/people/me`, the query key `people`'s pages use), the list by tab, one application, the overdue
// count, the decisions reject and waiting list (phase 2) and accept (phase 3, #800), each sending the `updatedAt` it
// was read with.
// Authorization stays on the routes and commands; a refused decision comes back as an outcome the page shows (409:
// changed by someone else, 404: gone) instead of a thrown error.
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { grantsFeature } from '@vereino/ui'
import type { ApplicationTab } from '../../lib/applications'
import type {
  ApplicationDetail,
  ApplicationList,
  ApplicationListItem,
  CourseQuoteOption,
  TrialSessionOptions,
  TrialSessionView,
} from '../../services/views'
import type { TrialCard, TrialParticipant } from '../../services/trials'

export type { ApplicationDetail, ApplicationList, ApplicationListItem, TrialSessionView, TrialCard, TrialParticipant }
export type { ApplicationFlag, ApplicationTab } from '../../lib/applications'

export type Translate = (key: string, params?: Record<string, string | number>) => string

// --- The member profile (the frame) ---

export type ClubProfile = {
  person: { id: string; firstName: string; lastName: string }
  wards: { personId: string; firstName: string; lastName: string }[]
  contexts: string[]
  locale: string
  club: {
    shortName: string | null
    /** The club's full name: the member header shows it when there is no short name (#1152). */
    name?: string | null
    defaultLocale: string
    timezone: string
    logoUrl: string | null
    accent: { color: string; foreground: '#000000' | '#ffffff' } | null
  }
  paymentsVisible: boolean
  /** The club has volunteer duties on: the member bar lists Duties behind More only then (#1181). */
  dutiesEnabled?: boolean
}

export type ClubProfileLoad = { status: 'ok'; profile: ClubProfile } | { status: 'not_linked' }

/** The query key of `people`'s member pages: the same entry, the same `{ status, profile }` shape. */
export const MEMBER_PROFILE_QUERY_KEY = ['people-me'] as const

export function useClubProfile() {
  return useQuery({
    queryKey: MEMBER_PROFILE_QUERY_KEY,
    queryFn: async (): Promise<ClubProfileLoad> => {
      const call = await apiCall<ClubProfile>('/api/people/me')
      if (call.status === 404) return { status: 'not_linked' }
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return { status: 'ok', profile: call.result }
    },
  })
}

// --- The list ---

export const APPLICATIONS_QUERY_KEY = 'enrolment-applications'
export const APPLICATION_QUERY_KEY = 'enrolment-application'
export const APPLICATIONS_API = '/api/enrolment/applications'

export type ApplicationFilters = {
  tab: ApplicationTab
  sectionId?: string | null
  overdue?: boolean
  q?: string
  page?: number
  pageSize?: number
}

export function applicationsUrl(filters: ApplicationFilters): string {
  const params = new URLSearchParams({ tab: filters.tab })
  if (filters.sectionId) params.set('sectionId', filters.sectionId)
  if (filters.overdue) params.set('overdue', '1')
  const q = filters.q?.trim()
  if (q && filters.tab !== 'closed') params.set('q', q)
  params.set('page', String(filters.page ?? 1))
  params.set('pageSize', String(filters.pageSize ?? 100))
  return `${APPLICATIONS_API}?${params.toString()}`
}

export async function fetchApplications(filters: ApplicationFilters): Promise<ApplicationList> {
  const call = await apiCall<ApplicationList>(applicationsUrl(filters))
  if (!call.ok || !call.result || !Array.isArray(call.result.items)) throw new Error(String(call.status))
  return call.result
}

export function useApplications(filters: ApplicationFilters, extraKey: readonly unknown[] = []) {
  return useQuery({
    queryKey: [APPLICATIONS_QUERY_KEY, filters, ...extraKey],
    queryFn: () => fetchApplications(filters),
  })
}

const VIEW_FEATURE = 'enrolment.applications.view'

/**
 * M-J1: the open `new` applications and how many of them are past the answer time; `null` for a caller without
 * `enrolment.applications.view` (a guardian, a coach). The `/club` Today spot does not enforce a widget's `features`,
 * so the platform feature check runs first and such a caller makes no read of the inbox (#483, lesson
 * `club-spot-widgets-hide-themselves-when-refused`).
 */
export function useApplicationCounts() {
  return useQuery({
    queryKey: [APPLICATIONS_QUERY_KEY, 'counts'],
    retry: 1,
    queryFn: async (): Promise<{ fresh: number; overdue: number } | null> => {
      const check = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ features: [VIEW_FEATURE] }),
      })
      const granted = check.ok && Array.isArray(check.result?.granted) ? check.result.granted.map(String) : []
      if (!grantsFeature(granted, VIEW_FEATURE)) return null
      const [all, late] = await Promise.all([
        fetchApplications({ tab: 'new', pageSize: 1 }),
        fetchApplications({ tab: 'new', overdue: true, pageSize: 1 }),
      ])
      return { fresh: all.total, overdue: late.total }
    },
  })
}

/** REQ-J17: the club's applications past the answer time (the administrator's dashboard). */
export function useOverdueCount(refreshKey: unknown, enabled: boolean) {
  return useQuery({
    queryKey: [APPLICATIONS_QUERY_KEY, 'overdue', refreshKey],
    enabled,
    queryFn: async (): Promise<number> => {
      const call = await apiCall<{ count?: number }>('/api/enrolment/overdue')
      if (!call.ok || typeof call.result?.count !== 'number') throw new Error(String(call.status))
      return call.result.count
    },
  })
}

/** The sections seen in the lists so far, by id (the section filter, M-J2). */
export function mergeSections(
  known: ReadonlyMap<string, string>,
  items: readonly Pick<ApplicationListItem, 'sectionId' | 'sectionName'>[],
): ReadonlyMap<string, string> {
  const missing = items.filter((item) => known.get(item.sectionId) !== item.sectionName)
  if (missing.length === 0) return known
  const next = new Map(known)
  for (const item of missing) next.set(item.sectionId, item.sectionName)
  return next
}

/** The waiting tab grouped by group, in the order the list sorts them (group name, then number). */
export function groupWaiting(
  items: readonly ApplicationListItem[],
): { key: string; groupName: string | null; items: ApplicationListItem[] }[] {
  const groups: { key: string; groupName: string | null; items: ApplicationListItem[] }[] = []
  for (const item of items) {
    const key = item.groupId ?? ''
    const last = groups.at(-1)
    if (last && last.key === key) last.items.push(item)
    else groups.push({ key, groupName: item.groupName, items: [item] })
  }
  return groups
}

// --- One application ---

export type ApplicationLoad = { status: 'ok'; application: ApplicationDetail } | { status: 'not_found' }

export async function fetchApplication(id: string): Promise<ApplicationLoad> {
  const call = await apiCall<ApplicationDetail>(`${APPLICATIONS_API}/${encodeURIComponent(id)}`)
  if (call.status === 404) return { status: 'not_found' }
  if (!call.ok || !call.result) throw new Error(String(call.status))
  return { status: 'ok', application: call.result }
}

export function useApplication(id: string) {
  return useQuery({
    queryKey: [APPLICATION_QUERY_KEY, id],
    queryFn: () => fetchApplication(id),
  })
}

// --- The decisions (phase 2: reject and waiting list) ---

export type DecisionOutcome =
  | { status: 'ok'; state: string; updatedAt: string; waitingNumber: number | null }
  | { status: 'conflict' }
  | { status: 'not_found' }
  | { status: 'invalid'; code: string | null }
  | { status: 'error' }

type DecisionAnswer = {
  ok?: boolean
  state?: string
  updatedAt?: string
  waitingNumber?: number | null
  code?: string
}

async function decide(
  id: string,
  action: 'reject' | 'waiting',
  body: Record<string, string>,
): Promise<DecisionOutcome> {
  let call
  try {
    call = await apiCall<DecisionAnswer>(`${APPLICATIONS_API}/${encodeURIComponent(id)}/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    return { status: 'error' }
  }
  return decisionOutcome(call)
}

function decisionOutcome(call: { ok: boolean; status: number; result?: DecisionAnswer | null }): DecisionOutcome {
  const result = call.result
  if (call.ok && result?.state && result.updatedAt) {
    return {
      status: 'ok',
      state: result.state,
      updatedAt: result.updatedAt,
      waitingNumber: result.waitingNumber ?? null,
    }
  }
  if (call.status === 409) return { status: 'conflict' }
  if (call.status === 404) return { status: 'not_found' }
  if (call.status === 400 || call.status === 422) return { status: 'invalid', code: result?.code ?? null }
  return { status: 'error' }
}

export function rejectApplication(id: string, reason: string, updatedAt: string): Promise<DecisionOutcome> {
  return decide(id, 'reject', { reason, updatedAt })
}

export function waitApplication(id: string, groupId: string, updatedAt: string): Promise<DecisionOutcome> {
  return decide(id, 'waiting', { groupId, updatedAt })
}

// --- The trial session (phase 4, #801) ---

export const TRIAL_SESSIONS_QUERY_KEY = 'enrolment-trial-sessions'

/** The next planned sessions of the application's group, or of `groupId` (the Trial sheet, M-J3). */
export function useTrialSessions(id: string, groupId: string | null) {
  return useQuery({
    queryKey: [TRIAL_SESSIONS_QUERY_KEY, id, groupId],
    enabled: Boolean(groupId),
    queryFn: async (): Promise<TrialSessionOptions> => {
      const params = groupId ? `?groupId=${encodeURIComponent(groupId)}` : ''
      const call = await apiCall<TrialSessionOptions>(
        `${APPLICATIONS_API}/${encodeURIComponent(id)}/trial-sessions${params}`,
      )
      if (!call.ok || !call.result || !Array.isArray(call.result.items)) throw new Error(String(call.status))
      return call.result
    },
  })
}

// --- The course fee preview of the accept sheet (course fees spec J-CF03 step 3, #1490) ---

export const COURSE_QUOTE_QUERY_KEY = 'enrolment-course-quote'

export type CourseQuote = NonNullable<CourseQuoteOption['quote']>

/**
 * What the child accepted into `groupId` on `startOn` will be charged by the group's course fee; `quote` null without
 * one. Read only while the sheet is open with a group and a valid day; a failed read leaves the rule text alone.
 */
export function useCourseQuote(id: string, groupId: string | null, startOn: string, enabled: boolean) {
  return useQuery({
    queryKey: [COURSE_QUOTE_QUERY_KEY, id, groupId, startOn],
    enabled: enabled && Boolean(groupId) && /^\d{4}-\d{2}-\d{2}$/.test(startOn),
    retry: false,
    queryFn: async (): Promise<CourseQuoteOption> => {
      const params = new URLSearchParams({ groupId: groupId ?? '', startOn })
      const call = await apiCall<CourseQuoteOption>(
        `${APPLICATIONS_API}/${encodeURIComponent(id)}/course-quote?${params.toString()}`,
      )
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return call.result
    },
  })
}

async function trialCall(
  id: string,
  method: 'POST' | 'DELETE',
  body: Record<string, string>,
): Promise<DecisionOutcome> {
  let call
  try {
    call = await apiCall<DecisionAnswer>(`${APPLICATIONS_API}/${encodeURIComponent(id)}/trial`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    return { status: 'error' }
  }
  return decisionOutcome(call)
}

export function proposeTrial(
  id: string,
  request: { occurrenceId: string; groupId: string | null; updatedAt: string },
): Promise<DecisionOutcome> {
  return trialCall(id, 'POST', {
    occurrenceId: request.occurrenceId,
    ...(request.groupId ? { groupId: request.groupId } : {}),
    updatedAt: request.updatedAt,
  })
}

export function withdrawTrial(id: string, updatedAt: string): Promise<DecisionOutcome> {
  return trialCall(id, 'DELETE', { updatedAt })
}

// --- The coach's "Trial participants" card (M-J4) ---

export const TRIAL_CARD_QUERY_KEY = 'enrolment-trial-card'

/** The trial participants of a session; null when the caller may not see them (404) or the module is off. */
export function useTrialCard(occurrenceId: string, enabled: boolean) {
  return useQuery({
    queryKey: [TRIAL_CARD_QUERY_KEY, occurrenceId],
    enabled: enabled && Boolean(occurrenceId),
    queryFn: async (): Promise<TrialCard | null> => {
      const call = await apiCall<TrialCard>(`/api/enrolment/trials?occurrenceId=${encodeURIComponent(occurrenceId)}`)
      if (call.status === 404 || call.status === 403) return null
      if (!call.ok || !call.result || !Array.isArray(call.result.items)) throw new Error(String(call.status))
      return call.result
    },
  })
}

export type MarkOutcome =
  | { status: 'ok'; outcome: 'present' | 'absent' | null; updatedAt: string }
  | { status: 'conflict' }
  | { status: 'error' }

export async function markTrial(
  applicationId: string,
  outcome: 'present' | 'absent' | null,
  updatedAt: string,
): Promise<MarkOutcome> {
  let call
  try {
    call = await apiCall<{ ok?: boolean; outcome?: 'present' | 'absent' | null; updatedAt?: string }>(
      `/api/enrolment/trials/${encodeURIComponent(applicationId)}`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ outcome, updatedAt }),
      },
    )
  } catch {
    return { status: 'error' }
  }
  if (call.ok && call.result?.ok && call.result.updatedAt) {
    return { status: 'ok', outcome: call.result.outcome ?? null, updatedAt: call.result.updatedAt }
  }
  if (call.status === 409 || call.status === 404) return { status: 'conflict' }
  return { status: 'error' }
}

// --- Accept (phase 3, #800) ---

export type AcceptRequest = {
  groupId: string
  startDay: string
  childPersonId: string | null
  guardianPersonId: string | null
  guardianBirthDate: string | null
  overLimit: boolean
  /** The decider confirmed adding a guardian to a reused child that the guardian does not guard yet (#1053). */
  confirmNewGuardian: boolean
  sendInvitation: boolean
  updatedAt: string
}

/** Why a reused person's invitation did not go to the typed address (#1053). */
export type InvitationNote = 'stored_address' | 'no_stored_address' | null

export type AcceptOutcome =
  | { status: 'ok'; invitation: 'sent' | 'skipped' | 'failed'; invitationNote: InvitationNote }
  | { status: 'conflict' }
  | { status: 'not_found' }
  /** Refused input, a full group, an overlap or a missing grant: the sheet stays open and names the problem. */
  | { status: 'invalid'; code: string | null; field: string | null }
  | { status: 'error' }

/** The 409 codes the accept sheet answers itself; any other 409 is "changed by someone else". */
const ACCEPT_REFUSALS = new Set([
  'group_full',
  'guardian_confirmation_required',
  'participant_already_in_group',
  'guardianship_duplicate',
])

export async function acceptApplication(id: string, request: AcceptRequest): Promise<AcceptOutcome> {
  let call
  try {
    call = await apiCall<{
      ok?: boolean
      invitation?: 'sent' | 'skipped' | 'failed'
      invitationNote?: InvitationNote
      code?: string
      field?: string
    }>(`${APPLICATIONS_API}/${encodeURIComponent(id)}/accept`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        groupId: request.groupId,
        startDay: request.startDay,
        child: { personId: request.childPersonId },
        guardian: { personId: request.guardianPersonId, birthDate: request.guardianBirthDate },
        overLimit: request.overLimit,
        confirmNewGuardian: request.confirmNewGuardian,
        sendInvitation: request.sendInvitation,
        updatedAt: request.updatedAt,
      }),
    })
  } catch {
    return { status: 'error' }
  }
  const result = call.result
  if (call.ok && result?.ok) {
    return { status: 'ok', invitation: result.invitation ?? 'skipped', invitationNote: result.invitationNote ?? null }
  }
  const code = result?.code ?? null
  if (call.status === 409 && code && ACCEPT_REFUSALS.has(code)) return { status: 'invalid', code, field: null }
  if (call.status === 409) return { status: 'conflict' }
  if (call.status === 404) return { status: 'not_found' }
  if (call.status === 400 || call.status === 403 || call.status === 422) {
    return { status: 'invalid', code, field: result?.field ?? null }
  }
  return { status: 'error' }
}

/** A fee in grosz as money in the reader's language. */
export function moneyLabel(grosz: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'PLN' }).format(grosz / 100)
}

// --- Formatting ---

/** A calendar date (`YYYY-MM-DD`) in the reader's language, read as that day whatever the zone. */
export function calendarDateLabel(date: string, locale: string): string {
  const parsed = new Date(`${date}T12:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return date
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(parsed)
}

/** An instant as a date in the club's zone. */
export function instantDateLabel(value: string | null, locale: string, timeZone: string): string {
  if (!value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return ''
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone }).format(parsed)
}

/** An instant as a date and time in the club's zone. */
export function instantDateTimeLabel(value: string | null, locale: string, timeZone: string): string {
  if (!value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return ''
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(parsed)
}

/** A session as "Thu, 3 Dec 2026, 17:00–18:00" in the reader's language and the club's zone. */
export function sessionLabel(
  session: Pick<TrialSessionView, 'startAt' | 'endAt'>,
  locale: string,
  timeZone: string,
): string {
  const start = new Date(session.startAt)
  const end = new Date(session.endAt)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return ''
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(start)
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone })
  return `${day}, ${time.format(start)}–${time.format(end)}`
}
