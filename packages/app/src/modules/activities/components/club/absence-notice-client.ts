// Client pieces of the absence notice pages (absence notices spec *UI and Interaction Contracts*; D-059; phase 1,
// #1420): the routes' shapes, the reads and writes, the member paths and the category's tag tone. Authorization stays
// on the routes and commands.
import { useQuery } from '@tanstack/react-query'
import { apiCall, apiCallOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { OWN_FORBIDDEN_HEADERS, nullWhenForbidden, type StatusTagTone } from '@vereino/ui'

export type AbsenceCategory = 'injury' | 'illness' | 'other'
export type AbsenceNoticeKind = 'session' | 'range' | 'open'
export type AbsenceNoticeStatus = 'active' | 'ended' | 'withdrawn'

export const ABSENCE_CATEGORIES: readonly AbsenceCategory[] = ['injury', 'illness', 'other']

/** The note's limit (REQ-AN03). */
export const ABSENCE_NOTE_MAX = 200

export const ABSENCE_NOTICES_API = '/api/activities/absence-notices'

export type AbsenceNoticeView = {
  id: string
  personId: string
  personName: string | null
  reportedAs: 'self' | 'guardian' | 'staff'
  reportedByName: string | null
  kind: AbsenceNoticeKind
  occurrenceId: string | null
  startsOn: string
  endsOn: string | null
  expectedReturnOn: string | null
  category: AbsenceCategory | null
  hasNote: boolean
  status: AbsenceNoticeStatus
  open: boolean
  /** Planned sessions of the next 14 days the notice covers (#1421). */
  upcomingSessions: number
  updatedAt: string
}

export type AbsenceNoticeDetail = AbsenceNoticeView & { note: string | null; closeReason: string | null }

export type AbsenceNoticePreview = {
  startsOn: string
  endsOn: string | null
  sessions: { id: string; startAt: string; occurrenceDate: string; groupName: string | null }[]
  skippedStarted: number
}

export type AbsenceNoticeWriteResult = {
  id: string
  status: AbsenceNoticeStatus
  updatedAt: string
  coveredSessions: string[]
  skippedStarted: number
}

/** The category's tag tone (spec *Design-system and theming*): never the `brand` variant. */
export const CATEGORY_TONE: Readonly<Record<AbsenceCategory, StatusTagTone>> = {
  injury: 'warning',
  illness: 'info',
  other: 'neutral',
}

/** `/club/absence-notices/new` with the person, the session and where to return after saving. */
export function newAbsenceNoticeHref(
  options: { personId?: string; occurrenceId?: string; name?: string; returnTo?: string } = {},
): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(options)) if (value) params.set(key, value)
  const query = params.toString()
  return query ? `/club/absence-notices/new?${query}` : '/club/absence-notices/new'
}

export function absenceNoticeHref(id: string, returnTo?: string): string {
  const path = `/club/absence-notices/${encodeURIComponent(id)}`
  return returnTo ? `${path}?returnTo=${encodeURIComponent(returnTo)}` : path
}

/** A return path of the member pages only (no open redirect). */
export function safeReturnTo(value: string | null | undefined, fallback: string): string {
  return value && value.startsWith('/club') && !value.startsWith('//') ? value : fallback
}

/**
 * A person's notices (`null`: refused, e.g. by the club access state of a lapsed club, #1727); the refusal never reaches
 * react-query, so no "Access denied" flash replaces a save's flash on the profile or a ward page.
 */
export function useAbsenceNotices(personId: string | null, enabled = true) {
  return useQuery({
    queryKey: ['activities-absence-notices', personId ?? 'all'],
    enabled,
    queryFn: async (): Promise<AbsenceNoticeView[] | null> => {
      const params: Record<string, string> = { pageSize: '50' }
      if (personId) params.personId = personId
      const page = await readAbsenceNoticeList(params)
      return page ? page.items : null
    },
  })
}

/** The group's absence page (the coordinator's list, J-AN03; #1421). */
export function groupAbsencesHref(groupId: string): string {
  return `/club/absence-notices?groupId=${encodeURIComponent(groupId)}`
}

export type AbsenceNoticeListPage = { items: AbsenceNoticeView[]; total: number }

/**
 * A list read that may answer 403 by design (a group the caller does not run): the refusal resolves to `null`, never
 * reaching react-query (lesson `query-error-with-403-status-raises-platform-toast`).
 */
export function readAbsenceNoticeList(query: Record<string, string>): Promise<AbsenceNoticeListPage | null> {
  return nullWhenForbidden(async () => {
    const call = await apiCall<{ items?: AbsenceNoticeView[]; total?: number }>(
      `${ABSENCE_NOTICES_API}?${new URLSearchParams(query).toString()}`,
      { headers: { ...OWN_FORBIDDEN_HEADERS } },
    )
    if (!call.ok || !call.result) throw Object.assign(new Error(String(call.status)), { status: call.status })
    return { items: call.result.items ?? [], total: call.result.total ?? 0 }
  })
}

/** A group's open notices, injuries first (`null`: the caller does not run the group). */
export function useGroupAbsences(groupId: string | null, pageSize = 100, enabled = true) {
  return useQuery({
    queryKey: ['activities-absence-notices', 'group', groupId, pageSize],
    enabled: enabled && groupId !== null,
    queryFn: () => readAbsenceNoticeList({ groupId: String(groupId), open: 'true', pageSize: String(pageSize) }),
  })
}

export function useAbsenceNotice(id: string | null, occurrenceId?: string | null) {
  return useQuery({
    queryKey: ['activities-absence-notice', id, occurrenceId ?? null],
    enabled: id !== null,
    queryFn: async (): Promise<AbsenceNoticeDetail> => {
      const query = occurrenceId ? `?occurrenceId=${encodeURIComponent(occurrenceId)}` : ''
      const call = await apiCall<AbsenceNoticeDetail>(
        `${ABSENCE_NOTICES_API}/${encodeURIComponent(String(id))}${query}`,
      )
      if (!call.ok || !call.result) throw Object.assign(new Error(String(call.status)), { status: call.status })
      return call.result
    },
  })
}

export async function previewAbsenceNotice(input: {
  personId: string
  kind: AbsenceNoticeKind
  occurrenceId?: string | null
  startsOn?: string | null
  endsOn?: string | null
}): Promise<AbsenceNoticePreview | null> {
  const params = new URLSearchParams({ personId: input.personId, kind: input.kind })
  if (input.occurrenceId) params.set('occurrenceId', input.occurrenceId)
  if (input.startsOn) params.set('startsOn', input.startsOn)
  if (input.endsOn && input.kind === 'range') params.set('endsOn', input.endsOn)
  const call = await apiCall<AbsenceNoticePreview>(`${ABSENCE_NOTICES_API}/preview?${params.toString()}`)
  return call.ok && call.result ? call.result : null
}

export type AbsenceNoticeInput = {
  personId: string
  kind: AbsenceNoticeKind
  occurrenceId?: string | null
  startsOn?: string | null
  endsOn?: string | null
  expectedReturnOn?: string | null
  category: AbsenceCategory
  note?: string | null
}

function body(input: Omit<AbsenceNoticeInput, 'personId'>) {
  return {
    kind: input.kind,
    ...(input.kind === 'session' ? { occurrenceId: input.occurrenceId } : { startsOn: input.startsOn }),
    ...(input.kind === 'range' ? { endsOn: input.endsOn } : {}),
    ...(input.kind === 'open' ? { expectedReturnOn: input.expectedReturnOn || null } : {}),
    category: input.category,
    note: input.note?.trim() ? input.note.trim() : null,
  }
}

async function send(url: string, method: 'POST' | 'PUT', data: unknown, errorMessage: string) {
  const call = await apiCallOrThrow<AbsenceNoticeWriteResult>(
    url,
    { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) },
    { errorMessage },
  )
  return call.result as AbsenceNoticeWriteResult
}

export function createAbsenceNotice(input: AbsenceNoticeInput, errorMessage: string) {
  return send(ABSENCE_NOTICES_API, 'POST', { personId: input.personId, ...body(input) }, errorMessage)
}

export function updateAbsenceNotice(
  id: string,
  input: Omit<AbsenceNoticeInput, 'personId'>,
  updatedAt: string,
  errorMessage: string,
) {
  return send(`${ABSENCE_NOTICES_API}/${encodeURIComponent(id)}`, 'PUT', { ...body(input), updatedAt }, errorMessage)
}

export function endAbsenceNotice(id: string, backOn: string | null, updatedAt: string, errorMessage: string) {
  return send(
    `${ABSENCE_NOTICES_API}/${encodeURIComponent(id)}/end`,
    'POST',
    { ...(backOn ? { backOn } : {}), updatedAt },
    errorMessage,
  )
}

export function withdrawAbsenceNotice(id: string, reason: string, updatedAt: string, errorMessage: string) {
  return send(
    `${ABSENCE_NOTICES_API}/${encodeURIComponent(id)}/withdraw`,
    'POST',
    { reason: reason.trim() || null, updatedAt },
    errorMessage,
  )
}

/** A club-zone calendar date in the reader's locale (`12.12.2026` in Polish). */
export function shortDate(value: string, locale: string): string {
  const date = new Date(`${value}T12:00:00.000Z`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(date)
}
