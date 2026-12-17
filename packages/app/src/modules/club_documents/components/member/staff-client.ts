'use client'
// The browser client of the staff pieces of the `club_documents` member area (participation declarations spec phase 2,
// J-PD04, REQ-PD06, REQ-PD07, REQ-PD09, REQ-PD14; #1698): the group link widget, the phone status page
// `/club/documents/status?groupId=` with "Remind" and paper confirmations, and the staff print list on
// `/club/documents`. Every read sends `OWN_FORBIDDEN_HEADERS` and resolves a refusal (401, 403) or an unknown record
// (404) to `null` (`nullWhenForbidden`), so no refusal reaches react-query and its "Access denied" toast (lesson
// `query-error-with-403-status-raises-platform-toast`).
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { OWN_FORBIDDEN_HEADERS, nullWhenForbidden } from '@vereino/ui'
import { DOCUMENTS_HREF } from './documents-client'

export const STATUS_FEATURE = 'club_documents.status'

export const STATUS_FEATURE_QUERY_KEY = 'club-documents-status-feature'
export const GROUP_STATUS_QUERY_KEY = 'club-documents-group-status'
export const STAFF_DOCUMENTS_QUERY_KEY = 'club-documents-staff-documents'

/** The longest note of a paper confirmation (REQ-PD09). */
export const PAPER_NOTE_MAX = 200

export function groupStatusHref(groupId: string): string {
  return `${DOCUMENTS_HREF}/status?groupId=${encodeURIComponent(groupId)}`
}

export function versionPrintHref(versionId: string): string {
  return `${DOCUMENTS_HREF}/versions/${encodeURIComponent(versionId)}/print`
}

export function groupHref(groupId: string): string {
  return `/club/groups/${encodeURIComponent(groupId)}`
}

export type StatusConfirmer = { personId: string; displayName: string | null; role: 'guardian' | 'self' }

export type StatusRow = {
  personId: string
  displayName: string | null
  state: 'confirmed' | 'missing' | 'no_confirmer'
  confirmationId: string | null
  confirmedAt: string | null
  confirmedByName: string | null
  channel: string | null
  versionNumber: number | null
  /** The paper picker; only for a caller who may remind, on an open row. */
  confirmers: StatusConfirmer[] | null
}

export type StatusDocument = {
  id: string
  kind: string
  title: string
  scopeKind: string
  validFrom: string | null
  validUntil: string | null
  asking: boolean
  currentVersion: { id: string; number: number; publishedAt: string } | null
  counts: { inScope: number; confirmed: number; missing: number; no_confirmer: number }
  reminder: { recipients: number; available: boolean; nextAllowedOn: string | null } | null
  rows: StatusRow[]
}

export type GroupStatus = {
  group: { id: string; name: string; sectionId: string | null }
  /** The club's calendar date (`YYYY-MM-DD`): the default and the latest date on a paper. */
  today: string
  canRemind: boolean
  items: StatusDocument[]
}

export type StaffDocument = {
  id: string
  kind: string
  title: string
  scopeKind: string
  scopeName: string | null
  validFrom: string | null
  validUntil: string | null
  currentVersion: { id: string; number: number; publishedAt: string }
}

class StaffReadError extends Error {
  constructor(readonly status: number) {
    super(`club_documents staff read failed (${String(status)})`)
  }
}

async function readOrNull<T>(path: string): Promise<T | null> {
  try {
    return await nullWhenForbidden(async () => {
      const call = await apiCall<T>(path, { headers: OWN_FORBIDDEN_HEADERS })
      if (!call.ok || !call.result) throw new StaffReadError(call.status)
      return call.result
    })
  } catch (error: unknown) {
    if (error instanceof StaffReadError && (error.status === 401 || error.status === 404)) return null
    throw error
  }
}

/** One group's documents with each participant's state; `null` when unknown, outside the caller's reach or refused. */
export function fetchGroupStatus(groupId: string): Promise<GroupStatus | null> {
  return readOrNull<GroupStatus>(`/api/club_documents/groups/${encodeURIComponent(groupId)}/status`)
}

/** The documents the caller may print as a blank version; an empty list for anyone without such a grant. */
export async function fetchStaffDocuments(): Promise<StaffDocument[]> {
  const result = await readOrNull<{ items?: StaffDocument[] }>('/api/club_documents/staff/documents')
  return result?.items ?? []
}

type WriteAnswer = { code?: unknown; error?: unknown; field?: unknown; nextAllowedOn?: unknown }

function codeOf(result: WriteAnswer | null | undefined): string | null {
  if (typeof result?.code === 'string') return result.code
  return typeof result?.error === 'string' && result.error.startsWith('club_documents_') ? result.error : null
}

export type RemindOutcome =
  | { ok: true; recipients: number; nextAllowedOn: string | null }
  | { ok: false; status: number; code: string | null; nextAllowedOn: string | null }

/** `POST /documents/{id}/reminders` for the missing people of one group. */
export async function remindGroup(documentId: string, groupId: string): Promise<RemindOutcome> {
  const call = await apiCall<{ recipients?: unknown; nextAllowedAt?: unknown } & WriteAnswer>(
    `/api/club_documents/documents/${encodeURIComponent(documentId)}/reminders`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...OWN_FORBIDDEN_HEADERS },
      body: JSON.stringify({ groupId }),
    },
  )
  if (call.ok) {
    return {
      ok: true,
      recipients: typeof call.result?.recipients === 'number' ? call.result.recipients : 0,
      nextAllowedOn: typeof call.result?.nextAllowedAt === 'string' ? call.result.nextAllowedAt : null,
    }
  }
  return {
    ok: false,
    status: call.status,
    code: codeOf(call.result),
    nextAllowedOn: typeof call.result?.nextAllowedOn === 'string' ? call.result.nextAllowedOn : null,
  }
}

export type PaperInput = {
  versionId: string
  subjectPersonId: string
  confirmedOn: string
  byPersonId: string | null
  note: string
}

export type PaperOutcome =
  { ok: true; created: boolean } | { ok: false; status: number; code: string | null; field: string | null }

/** `POST /documents/{id}/confirmations` with `channel: 'paper'` for one participant. */
export async function recordPaper(documentId: string, input: PaperInput): Promise<PaperOutcome> {
  const note = input.note.trim()
  const call = await apiCall<{ items?: Array<{ created?: unknown }> } & WriteAnswer>(
    `/api/club_documents/documents/${encodeURIComponent(documentId)}/confirmations`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...OWN_FORBIDDEN_HEADERS },
      body: JSON.stringify({
        channel: 'paper',
        versionId: input.versionId,
        subjectPersonIds: [input.subjectPersonId],
        confirmedOn: input.confirmedOn,
        ...(input.byPersonId ? { byPersonId: input.byPersonId } : {}),
        ...(note ? { note } : {}),
      }),
    },
  )
  if (call.ok) return { ok: true, created: call.result?.items?.[0]?.created === true }
  return {
    ok: false,
    status: call.status,
    code: codeOf(call.result),
    field: typeof call.result?.field === 'string' ? call.result.field : null,
  }
}

/** A club calendar date (`YYYY-MM-DD`) as `19.12.2026` (pl) or `19/12/2026` (en); no time zone shift. */
export function formatCalendarDate(date: string, locale: string): string {
  const parsed = new Date(`${date}T12:00:00.000Z`)
  if (Number.isNaN(parsed.getTime())) return date
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(
    parsed,
  )
}
