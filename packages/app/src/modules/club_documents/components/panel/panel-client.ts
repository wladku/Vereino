'use client'
// Client pieces shared by the club administrator's panel pages of `club_documents` (participation declarations spec
// *UI and Interaction Contracts*, `/backend/club/documents` and `/backend/club/documents/[id]`; REQ-PD01, REQ-PD02,
// REQ-PD06, REQ-PD14; #1697): the row shapes the routes answer, the API calls, the option sources of the scope
// pickers (the sections and groups CRUD lists of `club_core` and `groups`) and the label helpers.
import type { DataTableProps } from '@open-mercato/ui/backend/DataTable'
import type { CrudFieldOption } from '@open-mercato/ui/backend/CrudForm'
import { apiCallOrThrow, readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { fetchCrudList } from '@open-mercato/ui/backend/utils/crud'
import type { useT } from '@open-mercato/shared/lib/i18n/context'
import type { StatusTagStatus } from '@vereino/ui'
import type { DocumentKind, DocumentStatus, ScopeKind } from '../../lib/documents'

export type Translate = ReturnType<typeof useT>

export type TableColumns<T extends object> = DataTableProps<T>['columns']

export const LIST_HREF = '/backend/club/documents'
export const DOCUMENTS_API = '/api/club_documents/documents'
export const STATUS_API = '/api/club_documents/status'
export const DOCUMENTS_KEY = 'club_documents-panel-documents'
export const DOCUMENT_KEY = 'club_documents-panel-document'
export const STATUS_KEY = 'club_documents-panel-status'

export type DocumentRow = {
  id: string
  kind: DocumentKind
  title: string
  scopeKind: ScopeKind
  sectionId: string | null
  groupId: string | null
  scopeName: string | null
  validFrom: string | null
  validUntil: string | null
  status: DocumentStatus
  currentVersionId: string | null
  currentVersionNumber: number | null
  updatedAt: string
  inScopeCount: number
  confirmedCount: number
  missingCount: number
  noConfirmerCount: number
}

export type VersionRow = {
  id: string
  number: number
  title: string
  asksAgain: boolean
  changeReason: string | null
  publishedAt: string
  bodySha256: string
}

export type DocumentDetail = Omit<
  DocumentRow,
  'currentVersionNumber' | 'inScopeCount' | 'confirmedCount' | 'missingCount' | 'noConfirmerCount'
> & {
  draftBody: string | null
  versions: VersionRow[]
}

export type PublishPreview = {
  inScope: number
  confirmers: number
  guardians: number
  adults: number
  noConfirmer: number
  nextNumber: number
}

export const STATUS_STATES = ['confirmed', 'missing', 'no_confirmer'] as const
export type StatusState = (typeof STATUS_STATES)[number]

export type StatusRow = {
  personId: string
  displayName: string | null
  groups: Array<{ id: string; name: string }>
  state: StatusState
  confirmationId: string | null
  confirmedAt: string | null
  confirmedByName: string | null
  channel: string | null
  versionNumber: number | null
}

export type StatusPage = {
  items: StatusRow[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  counts: { inScope: number; confirmed: number; missing: number; no_confirmer: number }
}

type ListPage<T> = { items: T[]; total: number; page: number; pageSize: number; totalPages: number }

/** The query string of `params`, without the empty values. */
export function queryString(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '') search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

export function listDocuments(params: Record<string, string | number | null | undefined>) {
  return readApiResultOrThrow<ListPage<DocumentRow>>(`${DOCUMENTS_API}${queryString(params)}`)
}

export function readDocument(id: string) {
  return readApiResultOrThrow<DocumentDetail>(`${DOCUMENTS_API}/${encodeURIComponent(id)}`)
}

export function readPublishPreview(id: string) {
  return readApiResultOrThrow<PublishPreview>(`${DOCUMENTS_API}/${encodeURIComponent(id)}/publish-preview`)
}

export function readStatus(params: Record<string, string | number | null | undefined>) {
  return readApiResultOrThrow<StatusPage>(`${STATUS_API}${queryString(params)}`)
}

/** The text of a published version (the print route), to start the next draft from it. */
export async function readVersionBody(versionId: string): Promise<string> {
  const data = await readApiResultOrThrow<{ body: string }>(
    `/api/club_documents/versions/${encodeURIComponent(versionId)}/print`,
  )
  return data.body
}

async function sendJson<T>(path: string, method: 'POST' | 'PUT', body: Record<string, unknown>) {
  const call = await apiCallOrThrow<T>(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return call.result
}

export function createDocument(body: Record<string, unknown>) {
  return sendJson<{ id?: string }>(DOCUMENTS_API, 'POST', body)
}

export function updateDocument(id: string, body: Record<string, unknown>) {
  return sendJson<{ updatedAt?: string }>(`${DOCUMENTS_API}/${encodeURIComponent(id)}`, 'PUT', body)
}

export function documentAction(id: string, action: 'publish' | 'archive' | 'restore', body: Record<string, unknown>) {
  return sendJson<{ updatedAt?: string; number?: number; askedCount?: number }>(
    `${DOCUMENTS_API}/${encodeURIComponent(id)}/${action}`,
    'POST',
    body,
  )
}

/** "Copy for the next term" (phase 2, J-PD07, #1698): a new draft with the same kind, scope and text. */
export function copyDocument(
  id: string,
  body: { title: string | null; validFrom: string | null; validUntil: string | null },
) {
  return sendJson<{ id?: string }>(`${DOCUMENTS_API}/${encodeURIComponent(id)}/copy`, 'POST', body)
}

/** "Remind" (phase 2, REQ-PD07, #1698): the confirmers of every missing person of the club, at most every 3 days. */
export function remindDocument(id: string) {
  return sendJson<{ recipients?: number; nextAllowedAt?: string | null }>(
    `${DOCUMENTS_API}/${encodeURIComponent(id)}/reminders`,
    'POST',
    {},
  )
}

/** "Record paper" (phase 2, REQ-PD09, #1698): a signed paper received by staff, for one person. */
export function recordPaper(
  id: string,
  body: {
    versionId: string
    subjectPersonId: string
    confirmedOn: string
    byPersonId: string | null
    note: string | null
  },
) {
  return sendJson<{ items?: Array<{ confirmationId: string }>; skipped?: Array<{ reason: string }> }>(
    `${DOCUMENTS_API}/${encodeURIComponent(id)}/confirmations`,
    'POST',
    {
      channel: 'paper',
      versionId: body.versionId,
      subjectPersonIds: [body.subjectPersonId],
      confirmedOn: body.confirmedOn,
      byPersonId: body.byPersonId,
      note: body.note,
    },
  )
}

export type Confirmer = { personId: string; displayName: string | null; role: 'guardian' | 'self' }

export type GroupStatus = {
  items: Array<{ id: string; rows: Array<{ personId: string; confirmers: Confirmer[] | null }> }>
}

/** One group's published documents (`GET /groups/{id}/status`): the paper picker's confirmers of a person. */
export function readGroupStatus(groupId: string) {
  return readApiResultOrThrow<GroupStatus>(`/api/club_documents/groups/${encodeURIComponent(groupId)}/status`)
}

/** The `nextAllowedOn` date a refused reminder (429 `club_documents_reminder_too_soon`) names, or null. */
export function nextAllowedOnOf(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null
  const value = (error as { nextAllowedOn?: unknown }).nextAllowedOn
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}

/** The club's sections by name, for the section scope picker and the status table's section filter. */
export async function sectionOptions(): Promise<CrudFieldOption[]> {
  const data = await fetchCrudList<{ id: string; name: string | null }>('club_core/sections', {
    pageSize: 100,
    sortField: 'name',
    sortDir: 'asc',
  })
  return data.items.map((item) => ({ value: item.id, label: item.name ?? '' }))
}

/** The club's groups (of one section when given) by name, for the group scope picker and the status filter. */
export async function groupOptions(sectionId?: string | null): Promise<CrudFieldOption[]> {
  const data = await fetchCrudList<{ id: string; name: string | null }>('groups/groups', {
    pageSize: 100,
    sortField: 'name',
    sortDir: 'asc',
    ...(sectionId ? { sectionId } : {}),
  })
  return data.items.map((item) => ({ value: item.id, label: item.name ?? '' }))
}

/** The machine `code` and `field` of a refused request (the body fields the platform client copies onto the error). */
export function refusalOf(error: unknown): { code: string | null; field: string | null; status: number | null } {
  if (!error || typeof error !== 'object') return { code: null, field: null, status: null }
  const value = error as { code?: unknown; field?: unknown; status?: unknown }
  return {
    code: typeof value.code === 'string' ? value.code : null,
    field: typeof value.field === 'string' ? value.field : null,
    status: typeof value.status === 'number' ? value.status : null,
  }
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

/** The catalogue text of a `club_documents_*` code, else the server's message, else `fallback`. */
export function codedMessage(t: Translate, error: unknown, fallback: string): string {
  const { code } = refusalOf(error)
  if (code && code.startsWith('club_documents_')) return t(`club_documents.errors.${code}`)
  return errorMessage(error, fallback)
}

/** The catalogue key of `base` in the plural form of `count` (`one`, `few`, `many`, `other`) for `locale`. */
export function pluralKey(base: string, count: number, locale: string): string {
  const form = new Intl.PluralRules(locale).select(count)
  return `${base}.${form === 'one' || form === 'few' || form === 'many' ? form : 'other'}`
}

export function kindLabel(t: Translate, kind: DocumentKind): string {
  return t(`club_documents.panel.kind.${kind}`)
}

export function scopeLabel(t: Translate, row: Pick<DocumentRow, 'scopeKind' | 'scopeName'>): string {
  if (row.scopeKind === 'club') return t('club_documents.panel.scope.club')
  const name = row.scopeName ?? t('club_documents.panel.scope.unknown')
  return t(`club_documents.panel.scope.${row.scopeKind}Named`, { name })
}

const DOCUMENT_STATUS_TAG: Record<DocumentStatus, StatusTagStatus> = {
  draft: 'neutral',
  published: 'success',
  archived: 'closed',
}

export function documentStatusTag(status: DocumentStatus): StatusTagStatus {
  return DOCUMENT_STATUS_TAG[status]
}

const STATE_TAG: Record<StatusState, StatusTagStatus> = {
  confirmed: 'success',
  missing: 'warning',
  no_confirmer: 'error',
}

export function stateTag(state: StatusState): StatusTagStatus {
  return STATE_TAG[state]
}

/** An instant in the club's zone, as a short date and time of `locale`. */
export function instantLabel(value: string | null, locale: string, timeZone: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(date)
}

/** A calendar date (`YYYY-MM-DD`) as a medium date of `locale`. */
export function dateLabel(value: string | null, locale: string): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${value}T00:00:00Z`),
  )
}

export function versionPrintHref(versionId: string): string {
  return `/club/documents/versions/${encodeURIComponent(versionId)}/print`
}

export function confirmationPrintHref(confirmationId: string): string {
  return `/club/documents/confirmations/${encodeURIComponent(confirmationId)}/print`
}
