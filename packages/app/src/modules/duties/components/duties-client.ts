'use client'
// The browser client of `duties` (volunteer duty spec M-D1, S-D1, B-D1; phase 1, #1126): the feature check and the
// switch a `/club` spot widget reads before its first duties read (lesson `club-spot-widgets-hide-themselves-when-
// refused`), the session view, the writes, the coordinator's phone reveal and the administrator's settings. Every read
// that may be refused sends `OWN_FORBIDDEN_HEADERS` and resolves a 403 (and a 401/404: no feature, duties off, not the
// caller's session) to `null` through `nullWhenForbidden`, so no refusal reaches react-query and its "Access denied"
// toast (lesson `query-error-with-403-status-raises-platform-toast`). Every write answers `{ ok, status, code, message }`
// so the caller shows the coded refusal next to the slot or the field it concerns.
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { OWN_FORBIDDEN_HEADERS, grantedFromFeatureCheck, grantsFeature, nullWhenForbidden } from '@vereino/ui'
import type { SlotAudience } from '../lib/rules'
import type { TemplateItem } from '../lib/templates'

/** Every audience a slot shows: `group`, `section`, and `event` for a slot on a club event as a whole (phase 5). */
export type Audience = SlotAudience

export const DUTIES_QUERY_KEY = 'duties-occurrence'
export const DUTIES_STATUS_QUERY_KEY = 'duties-status'
export const DUTIES_FEATURE_QUERY_KEY = 'duties-feature'
export const DUTIES_SETTINGS_QUERY_KEY = 'duties-settings'

export const DUTIES_USE_FEATURE = 'duties.use'
export const DUTIES_MANAGE_FEATURE = 'duties.manage'

/** The limits of the forms: the same numbers the commands validate. */
export {
  CAPACITY_MAX,
  CAPACITY_MIN,
  CUTOFF_HOURS_MAX,
  CUTOFF_HOURS_MIN,
  DEFAULT_CUTOFF_HOURS,
  NAME_MAX,
  NOTES_MAX,
} from '../lib/rules'

export type VolunteerView = {
  name: string
  mine: boolean
  status: string
  signupId?: string
  updatedAt?: string
}

export type SlotView = {
  id: string
  /** `event`: the slot sits on the club event as a whole and shows on every part's page (phase 5). */
  target: 'session' | 'event'
  name: string
  startsAt: string
  endsAt: string
  capacity: number
  taken: number
  free: number
  audience: Audience
  notes: string | null
  status: 'open' | 'cancelled'
  closed: boolean
  canSignUp: boolean
  /** The caller may edit and cancel the slot. */
  canEdit: boolean
  /** The caller may release its volunteers and see their phones. */
  canCoordinate: boolean
  volunteers: VolunteerView[]
  /** `expiresAt`: when an assignment waiting for the caller's answer lapses (phase 4). */
  mySignup: { id: string; status: string; afterCutoff: boolean; expiresAt: string | null; updatedAt: string } | null
  /** A swap request the caller may take over (phase 3, #1128). */
  takeOver: { signupId: string; updatedAt: string } | null
  updatedAt: string
}

export type OccurrenceDuties = {
  session: {
    id: string
    startAt: string
    endAt: string
    status: string
    activityName: string | null
    placeLabel: string | null
  }
  /** The club event the session is a part of (phase 5); null otherwise. */
  clubEvent: {
    id: string
    name: string
    startAt: string | null
    endAt: string | null
    status: 'planned' | 'cancelled'
    canManage: boolean
  } | null
  cutoffHours: number
  minor: boolean
  canManage: boolean
  canCoordinate: boolean
  slots: SlotView[]
}

export type Contact = { personId: string; fullName: string; phone: string | null; shared: boolean }

/** `enabled`: the club's own setting; `available`: the instance switch `VEREINO_DUTIES` (#1263). */
export type DutiesSettings = {
  enabled: boolean
  available: boolean
  withdrawCutoffHours: number
  updatedAt: string | null
}

export type DutiesImpact = { futureSlots: number; volunteers: number }

/** A failed read with its HTTP status (`status` 403 is what `nullWhenForbidden` resolves to `null`). */
class DutiesReadError extends Error {
  constructor(readonly status: number) {
    super(`duties read failed (${String(status)})`)
  }
}

async function read<T>(path: string): Promise<T> {
  const call = await apiCall<T>(path, { headers: OWN_FORBIDDEN_HEADERS })
  if (!call.ok || !call.result) throw new DutiesReadError(call.status)
  return call.result
}

/**
 * A read that renders nothing when it does not apply: 401, 403 (no feature, through `nullWhenForbidden`) and 404 (duties
 * off, an unknown or other-club session, a caller outside its audiences) resolve to `null`; any other failure throws so
 * the section shows its error with a retry.
 */
async function readOrNull<T>(path: string): Promise<T | null> {
  try {
    return await nullWhenForbidden(() => read<T>(path))
  } catch (error: unknown) {
    if (error instanceof DutiesReadError && (error.status === 401 || error.status === 404)) return null
    throw error
  }
}

/**
 * Whether the caller holds `feature`; a refused check grants nothing. Runs before any duties read. A failed check (5xx,
 * no answer) throws, so the query retries it (`FEATURE_CHECK_RETRIES`) instead of hiding the tile for good (#2037).
 */
export async function holdsFeature(feature: string): Promise<boolean> {
  const check = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...OWN_FORBIDDEN_HEADERS },
    body: JSON.stringify({ features: [feature] }),
  })
  return grantsFeature(grantedFromFeatureCheck(check), feature)
}

/** The club switch (`GET /api/duties/status`, never 404 for a holder of `duties.use`); false when it cannot be read. */
export async function dutiesEnabled(): Promise<boolean> {
  const status = await readOrNull<{ enabled?: unknown }>('/api/duties/status')
  return status?.enabled === true
}

export function fetchOccurrenceDuties(occurrenceId: string): Promise<OccurrenceDuties | null> {
  return readOrNull<OccurrenceDuties>(`/api/duties/occurrences/${encodeURIComponent(occurrenceId)}`)
}

export type ValidationIssue = { path?: unknown[]; message?: string }

export type WriteOutcome =
  { ok: true } | { ok: false; status: number; code: string | null; message: string | null; issues: ValidationIssue[] }

async function write(
  path: string,
  method: 'POST' | 'PUT' | 'DELETE',
  body: Record<string, unknown>,
): Promise<WriteOutcome> {
  const call = await apiCall<{ error?: unknown; code?: unknown; details?: unknown }>(path, {
    method,
    headers: { 'content-type': 'application/json', ...OWN_FORBIDDEN_HEADERS },
    body: JSON.stringify(body),
  })
  if (call.ok) return { ok: true }
  return {
    ok: false,
    status: call.status,
    code: typeof call.result?.code === 'string' ? call.result.code : null,
    message: typeof call.result?.error === 'string' ? call.result.error : null,
    issues: Array.isArray(call.result?.details) ? (call.result.details as ValidationIssue[]) : [],
  }
}

export function signUp(slotId: string): Promise<WriteOutcome> {
  return write(`/api/duties/slots/${encodeURIComponent(slotId)}/sign-up`, 'POST', {})
}

export function withdraw(signupId: string, updatedAt: string): Promise<WriteOutcome> {
  return write(`/api/duties/signups/${encodeURIComponent(signupId)}/withdraw`, 'POST', { updatedAt })
}

export function release(signupId: string, updatedAt: string): Promise<WriteOutcome> {
  return write(`/api/duties/signups/${encodeURIComponent(signupId)}/release`, 'POST', { updatedAt })
}

export type SlotInput = {
  name: string
  startsAt: string
  endsAt: string
  capacity: number
  audience: Audience
  notes: string | null
}

/** A new slot on the session, or with audience `event` on its club event as a whole (phase 5). */
export function createSlot(
  target: { occurrenceId: string } | { clubEventId: string },
  input: SlotInput,
): Promise<WriteOutcome> {
  return write('/api/duties/slots', 'POST', { ...target, ...input })
}

export function updateSlot(slotId: string, input: SlotInput, updatedAt: string): Promise<WriteOutcome> {
  return write(`/api/duties/slots/${encodeURIComponent(slotId)}`, 'PUT', { ...input, updatedAt })
}

export function cancelSlot(slotId: string, updatedAt: string): Promise<WriteOutcome> {
  return write(`/api/duties/slots/${encodeURIComponent(slotId)}/cancel`, 'POST', { updatedAt })
}

/** The coordinator's phone reveal; it writes the action log, so it runs only on the explicit click. */
export async function fetchContacts(slotId: string): Promise<Contact[] | null> {
  const contacts = await readOrNull<{ items?: Contact[] }>(`/api/duties/slots/${encodeURIComponent(slotId)}/contacts`)
  return contacts ? (contacts.items ?? []) : null
}

export const SETTINGS_API = '/api/duties/settings'
export const IMPACT_API = '/api/duties/impact'

/** Whether the who-sees-what text was shown in this browser before a first sign-up (Q-VD04). */
const PRIVACY_SEEN_KEY = 'vereino.duties.privacySeen'

export function privacySeen(): boolean {
  try {
    return window.localStorage.getItem(PRIVACY_SEEN_KEY) === '1'
  } catch {
    return false
  }
}

export function markPrivacySeen(): void {
  try {
    window.localStorage.setItem(PRIVACY_SEEN_KEY, '1')
  } catch {
    // Private mode: the text shows again next time, which is harmless.
  }
}

// Phase 2 (#1127): templates (S-D3, **From a template** in S-D1) and the caller's duties (M-D2, M-D3).

export const DUTIES_TEMPLATES_QUERY_KEY = 'duties-templates'
export const DUTIES_MY_QUERY_KEY = 'duties-my'
export const DUTIES_MY_SUMMARY_QUERY_KEY = 'duties-my-summary'
export const DUTIES_COORDINATE_FEATURE = 'duties.coordinate'

export const DUTIES_HREF = '/club/duties'
export const DUTIES_TEMPLATES_HREF = '/club/duties/templates'

/** The member session page with its "Duties" section. */
export function sessionDutiesHref(occurrenceId: string): string {
  return `/club/occurrences/${encodeURIComponent(occurrenceId)}#duties`
}

export { DURATION_MAX, DURATION_MIN, START_OFFSET_MAX, START_OFFSET_MIN, TEMPLATE_ITEMS_MAX } from '../lib/templates'
export type { TemplateItem }

export type TemplateView = {
  id: string
  sectionId: string
  sectionName: string | null
  name: string
  items: TemplateItem[]
  people: number
  canEdit: boolean
  updatedAt: string
}

export type TemplatesList = {
  items: TemplateView[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  sections: { id: string; name: string }[]
}

/** The templates of a session's section (the S-D1 sheet), or of every section the caller coordinates (S-D3). */
export function fetchTemplates(filter: { occurrenceId?: string } = {}): Promise<TemplatesList | null> {
  const params = new URLSearchParams({ pageSize: '100' })
  if (filter.occurrenceId) params.set('occurrenceId', filter.occurrenceId)
  return readOrNull<TemplatesList>(`/api/duties/templates?${params.toString()}`)
}

export type TemplateInput = { name: string; items: TemplateItem[] }

export function createTemplate(sectionId: string, input: TemplateInput): Promise<WriteOutcome> {
  return write('/api/duties/templates', 'POST', { sectionId, ...input })
}

export function updateTemplate(id: string, input: TemplateInput, updatedAt: string): Promise<WriteOutcome> {
  return write(`/api/duties/templates/${encodeURIComponent(id)}`, 'PUT', { ...input, updatedAt })
}

export function deleteTemplate(id: string, updatedAt: string): Promise<WriteOutcome> {
  return write(`/api/duties/templates/${encodeURIComponent(id)}`, 'DELETE', { updatedAt })
}

export function applyTemplate(occurrenceId: string, templateId: string): Promise<WriteOutcome> {
  return write(`/api/duties/occurrences/${encodeURIComponent(occurrenceId)}/apply-template`, 'POST', { templateId })
}

export type MyDuty = {
  signupId: string
  slotId: string
  occurrenceId: string
  name: string
  startsAt: string
  endsAt: string
  status: string
  activityName: string | null
  placeLabel: string | null
  afterCutoff: boolean
  /** When an assignment waiting for the caller's answer lapses (phase 4); null otherwise. */
  expiresAt: string | null
  updatedAt: string
}

export type OpenDuty = {
  slotId: string
  occurrenceId: string
  name: string
  startsAt: string
  endsAt: string
  capacity: number
  free: number
  audience: Audience
  notes: string | null
  activityName: string | null
  placeLabel: string | null
}

export type MyDuties = {
  cutoffHours: number
  mine: MyDuty[]
  open: { items: OpenDuty[]; total: number; page: number; pageSize: number; totalPages: number }
}

export type MyDutiesSummary = { next: MyDuty | null; openCount: number }

export function fetchMyDuties(pageSize: number): Promise<MyDuties | null> {
  return readOrNull<MyDuties>(`/api/duties/my?pageSize=${String(pageSize)}`)
}

export function fetchMyDutiesSummary(): Promise<MyDutiesSummary | null> {
  return readOrNull<MyDutiesSummary>('/api/duties/my?summary=today')
}

// Phase 3 (#1128): swap requests and take-overs (M-D1), the unfilled view with help requests and the share text (S-D2),
// and the row badge of the staff session list.

export const DUTIES_OPEN_QUERY_KEY = 'duties-open'
export const DUTIES_COUNTS_QUERY_KEY = 'duties-counts'
export const DUTIES_OPEN_HREF = '/club/duties/open'

export function requestSwap(signupId: string, updatedAt: string): Promise<WriteOutcome> {
  return write(`/api/duties/signups/${encodeURIComponent(signupId)}/swap-request`, 'POST', { updatedAt })
}

export function takeOver(signupId: string, updatedAt: string): Promise<WriteOutcome> {
  return write(`/api/duties/signups/${encodeURIComponent(signupId)}/take-over`, 'POST', { updatedAt })
}

export type HelpOutcome =
  | { ok: true; recipientCount: number; nextHelpRequestAt: string | null }
  | { ok: false; status: number; code: string | null; message: string | null; nextAt: string | null }

/** "Ask for help" for a slot; a refusal within 6 hours carries `nextAt`. */
export async function requestHelp(slotId: string): Promise<HelpOutcome> {
  const call = await apiCall<{
    recipientCount?: unknown
    nextHelpRequestAt?: unknown
    error?: unknown
    code?: unknown
    nextAt?: unknown
  }>(`/api/duties/slots/${encodeURIComponent(slotId)}/help-request`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...OWN_FORBIDDEN_HEADERS },
    body: JSON.stringify({}),
  })
  const body = call.result
  if (call.ok) {
    return {
      ok: true,
      recipientCount: typeof body?.recipientCount === 'number' ? body.recipientCount : 0,
      nextHelpRequestAt: typeof body?.nextHelpRequestAt === 'string' ? body.nextHelpRequestAt : null,
    }
  }
  return {
    ok: false,
    status: call.status,
    code: typeof body?.code === 'string' ? body.code : null,
    message: typeof body?.error === 'string' ? body.error : null,
    nextAt: typeof body?.nextAt === 'string' ? body.nextAt : null,
  }
}

export type UnfilledSlot = {
  slotId: string
  /** The session the slot shows on (for a slot on a club event, its first planned part). */
  occurrenceId: string
  /** Set for a slot on a club event as a whole (phase 5). */
  clubEventId: string | null
  sectionId: string | null
  name: string
  startsAt: string
  endsAt: string
  capacity: number
  free: number
  audience: Audience
  swapRequested: number
  /** Assignments waiting for the person's answer (phase 4). */
  assignmentsWaiting: number
  activityName: string | null
  placeLabel: string | null
  sessionStartAt: string
  lastHelpRequestAt: string | null
  nextHelpRequestAt: string | null
  canCoordinate: boolean
}

export type UnfilledPage = { items: UnfilledSlot[]; total: number; page: number; pageSize: number; totalPages: number }

export function fetchOpenSlots(): Promise<UnfilledPage | null> {
  return readOrNull<UnfilledPage>('/api/duties/open?pageSize=100')
}

export type FreePlaceCount = { occurrenceId: string; freePlaces: number }

/** The row badge's batch: free places per session; `[]` when it cannot be read (the badge hides). */
export async function fetchFreePlaceCounts(occurrenceIds: readonly string[]): Promise<FreePlaceCount[]> {
  if (occurrenceIds.length === 0) return []
  const params = new URLSearchParams({ occurrenceIds: occurrenceIds.join(',') })
  const counts = await readOrNull<{ items?: FreePlaceCount[] }>(`/api/duties/counts?${params.toString()}`)
  return counts?.items ?? []
}

// Phase 4 (#1129): assignments with acceptance (**Assign** in S-D1 and S-D2, **Accept** / **Decline** in M-D1 and M-D2)
// and the coordinator's fairness view (S-D4).

export const DUTIES_CANDIDATES_QUERY_KEY = 'duties-candidates'
export const DUTIES_FAIRNESS_QUERY_KEY = 'duties-fairness'
export const DUTIES_FAIRNESS_HREF = '/club/duties/fairness'

export type Candidate = { personId: string; fullName: string; overlap: boolean }

export type CandidatesPage = { items: Candidate[]; total: number; page: number; pageSize: number; totalPages: number }

/** The eligible people not on the slot; null when the caller may not assign on it (or it no longer takes people). */
export function fetchCandidates(slotId: string, q: string): Promise<CandidatesPage | null> {
  const params = new URLSearchParams({ pageSize: '50' })
  if (q.trim()) params.set('q', q.trim())
  return readOrNull<CandidatesPage>(`/api/duties/slots/${encodeURIComponent(slotId)}/candidates?${params.toString()}`)
}

export function assign(slotId: string, personId: string): Promise<WriteOutcome> {
  return write(`/api/duties/slots/${encodeURIComponent(slotId)}/assign`, 'POST', { personId })
}

export function acceptAssignment(signupId: string, updatedAt: string): Promise<WriteOutcome> {
  return write(`/api/duties/signups/${encodeURIComponent(signupId)}/accept`, 'POST', { updatedAt })
}

export function declineAssignment(signupId: string, updatedAt: string): Promise<WriteOutcome> {
  return write(`/api/duties/signups/${encodeURIComponent(signupId)}/decline`, 'POST', { updatedAt })
}

export type FairnessFamily = {
  familyLabel: string
  members: string[]
  done: number
  upcoming: number
  swapped: number
  released: number
}

export type FairnessView = {
  items: FairnessFamily[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  sectionId: string | null
  period: { from: string; to: string }
  sections: { id: string; name: string }[]
}

export type FairnessFilter = { sectionId: string | null; from: string | null; to: string | null }

export type FairnessOutcome = { ok: true; view: FairnessView } | { ok: false; status: number; message: string | null }

/** S-D4: one section's families in a period; a refused period (400) comes back with its message. */
export async function fetchFairness(filter: FairnessFilter): Promise<FairnessOutcome> {
  const params = new URLSearchParams({ pageSize: '500' })
  if (filter.sectionId) params.set('sectionId', filter.sectionId)
  if (filter.from && filter.to) {
    params.set('from', filter.from)
    params.set('to', filter.to)
  }
  const call = await apiCall<FairnessView & { error?: unknown }>(`/api/duties/fairness?${params.toString()}`, {
    headers: OWN_FORBIDDEN_HEADERS,
  })
  if (call.ok && call.result) return { ok: true, view: call.result }
  return {
    ok: false,
    status: call.status,
    message: typeof call.result?.error === 'string' ? call.result.error : null,
  }
}
