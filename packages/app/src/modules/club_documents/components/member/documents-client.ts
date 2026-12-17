'use client'
// The browser client of the `club_documents` member pages, the Today card, the ward and profile widgets and the print
// pages (participation declarations spec *UI and Interaction Contracts*; REQ-PD03–PD05, REQ-PD08, REQ-PD14; #1697). A
// `/club` spot widget checks `club_documents.confirm` with `POST /api/auth/feature-check` before its first read (lesson
// `club-spot-widgets-hide-themselves-when-refused`). Every read sends `OWN_FORBIDDEN_HEADERS` and resolves a 403 to
// `null` through `nullWhenForbidden`, and a 404 to a "not found" outcome, so no refusal reaches react-query and its
// "Access denied" toast (lesson `query-error-with-403-status-raises-platform-toast`).
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { OWN_FORBIDDEN_HEADERS, grantsFeature, nullWhenForbidden } from '@vereino/ui'

export const CONFIRM_FEATURE = 'club_documents.confirm'

export const DOCUMENTS_HREF = '/club/documents'

export const FEATURE_QUERY_KEY = 'club-documents-feature'
export const PENDING_QUERY_KEY = 'club-documents-pending'
export const LIST_QUERY_KEY = 'club-documents-list'
export const PERSON_QUERY_KEY = 'club-documents-person'
export const DETAIL_QUERY_KEY = 'club-documents-detail'
export const CONFIRMATION_PRINT_QUERY_KEY = 'club-documents-confirmation-print'
export const VERSION_PRINT_QUERY_KEY = 'club-documents-version-print'

export const DOCUMENT_KINDS = ['membership', 'rules', 'term_participation', 'other'] as const

export function documentHref(id: string): string {
  return `${DOCUMENTS_HREF}/${encodeURIComponent(id)}`
}

export function confirmationPrintHref(confirmationId: string): string {
  return `${DOCUMENTS_HREF}/confirmations/${encodeURIComponent(confirmationId)}/print`
}

export type MemberConfirmation = {
  id: string
  versionNumber: number
  confirmedAt: string
  confirmedByName: string | null
  channel: string
}

export type MemberSubject = {
  personId: string
  displayName: string | null
  relation: 'self' | 'ward'
  state: 'confirmed' | 'missing'
  canConfirm: boolean
  confirmation: MemberConfirmation | null
}

export type MemberDocument = {
  id: string
  kind: string
  title: string
  scopeKind: string
  scopeName: string | null
  status: string
  validFrom: string | null
  validUntil: string | null
  asking: boolean
  awaiting: boolean
  currentVersion: {
    id: string
    number: number
    title: string
    asksAgain: boolean
    changeReason: string | null
    publishedAt: string
    bodySha256: string
  } | null
  subjects: MemberSubject[]
}

export type MemberHistoryEntry = MemberConfirmation & { subjectPersonId: string }

export type MemberDocumentDetail = MemberDocument & { body: string | null; history: MemberHistoryEntry[] }

export type ConfirmationPrint = {
  id: string
  reference: string
  clubName: string | null
  timeZone: string
  document: { id: string; kind: string; title: string; scopeKind: string; scopeName: string | null }
  version: { id: string; number: number; publishedAt: string; body: string }
  bodySha256: string
  hashLabel: string
  subject: { name: string | null; birthYear: number | null }
  confirmer: { name: string | null; erased: boolean } | null
  byRole: string | null
  channel: string
  confirmedAt: string
  recordedAt: string
  locale: string
}

export type VersionPrint = {
  clubName: string | null
  timeZone: string
  documentId: string
  documentTitle: string
  kind: string
  scopeKind: string
  scopeName: string | null
  number: number
  publishedAt: string
  asksAgain: boolean
  changeReason: string | null
  body: string
  bodySha256: string
  hashLabel: string
}

/** A failed read with its HTTP status (`status` 403 is what `nullWhenForbidden` resolves to `null`). */
class DocumentsReadError extends Error {
  constructor(readonly status: number) {
    super(`club_documents read failed (${String(status)})`)
  }
}

async function read<T>(path: string): Promise<T> {
  const call = await apiCall<T>(path, { headers: OWN_FORBIDDEN_HEADERS })
  if (!call.ok || !call.result) throw new DocumentsReadError(call.status)
  return call.result
}

/** A read that may be refused or not apply: `null` for 401, 403 and 404; any other failure throws (error + retry). */
async function readOrNull<T>(path: string): Promise<T | null> {
  try {
    return await nullWhenForbidden(() => read<T>(path))
  } catch (error: unknown) {
    if (error instanceof DocumentsReadError && (error.status === 401 || error.status === 404)) return null
    throw error
  }
}

/** Whether the caller holds `feature`; a refused or failed check grants nothing. Runs before any documents read. */
export async function holdsFeature(feature: string): Promise<boolean> {
  const check = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...OWN_FORBIDDEN_HEADERS },
    body: JSON.stringify({ features: [feature] }),
  })
  const granted = check.ok && Array.isArray(check.result?.granted) ? check.result.granted.map(String) : []
  return grantsFeature(granted, feature)
}

/** The Today card's count; `null` when it cannot be read (the card hides). */
export async function fetchPendingCount(): Promise<number | null> {
  const result = await readOrNull<{ count?: unknown }>('/api/club_documents/me/pending')
  return typeof result?.count === 'number' ? result.count : null
}

/** The caller's documents (`null`: refused); `personId` narrows to one person (the ward and profile widgets). */
export async function fetchMyDocuments(personId?: string): Promise<MemberDocument[] | null> {
  const query = personId ? `?personId=${encodeURIComponent(personId)}` : ''
  const result = await readOrNull<{ items?: MemberDocument[] }>(`/api/club_documents/me/documents${query}`)
  return result ? (result.items ?? []) : null
}

/** One document for the caller; `null` when it does not apply, is unknown or is refused. */
export function fetchMyDocument(id: string): Promise<MemberDocumentDetail | null> {
  return readOrNull<MemberDocumentDetail>(`/api/club_documents/me/documents/${encodeURIComponent(id)}`)
}

export function fetchConfirmationPrint(id: string): Promise<ConfirmationPrint | null> {
  return readOrNull<ConfirmationPrint>(`/api/club_documents/confirmations/${encodeURIComponent(id)}`)
}

export function fetchVersionPrint(id: string): Promise<VersionPrint | null> {
  return readOrNull<VersionPrint>(`/api/club_documents/versions/${encodeURIComponent(id)}/print`)
}

export type ConfirmOutcome =
  | {
      ok: true
      items: Array<{ subjectPersonId: string; confirmationId: string; created: boolean }>
      skipped: Array<{ subjectPersonId: string; reason: string }>
    }
  | { ok: false; status: number; code: string | null }

/** `POST /documents/{id}/confirmations`: one confirmation per ticked subject of the version the page shows. */
export async function confirmDocument(
  documentId: string,
  versionId: string,
  subjectPersonIds: readonly string[],
): Promise<ConfirmOutcome> {
  const call = await apiCall<{
    items?: Array<{ subjectPersonId: string; confirmationId: string; created: boolean }>
    skipped?: Array<{ subjectPersonId: string; reason: string }>
    code?: unknown
    error?: unknown
  }>(`/api/club_documents/documents/${encodeURIComponent(documentId)}/confirmations`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...OWN_FORBIDDEN_HEADERS },
    body: JSON.stringify({ versionId, subjectPersonIds }),
  })
  if (call.ok) return { ok: true, items: call.result?.items ?? [], skipped: call.result?.skipped ?? [] }
  const code = typeof call.result?.code === 'string' ? call.result.code : null
  const error = typeof call.result?.error === 'string' && call.result.error.startsWith('club_documents_')
  return { ok: false, status: call.status, code: code ?? (error ? String(call.result?.error) : null) }
}

/** The CLDR plural form of `count` in `locale` (`one`, `few`, `many`, `other`; `zero`/`two` fall back to `other`). */
export function pluralForm(locale: string, count: number): 'one' | 'few' | 'many' | 'other' {
  const form = new Intl.PluralRules(locale).select(count)
  return form === 'one' || form === 'few' || form === 'many' ? form : 'other'
}

/** The kind's catalog key; an unknown kind reads as "Other document". */
export function kindKey(kind: string): string {
  return `club_documents.kinds.${(DOCUMENT_KINDS as readonly string[]).includes(kind) ? kind : 'other'}`
}

function zoneOrLocal(timeZone: string | null | undefined): string {
  return timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
}

/** A date as `16.12.2026` (pl) or `16/12/2026` (en) in the club's zone. */
export function formatDate(at: string, locale: string, timeZone: string | null | undefined): string {
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: zoneOrLocal(timeZone),
  }).format(new Date(at))
}

/** A date and time as `16.12.2026, 18:04` in the club's zone. */
export function formatDateTime(at: string, locale: string, timeZone: string | null | undefined): string {
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zoneOrLocal(timeZone),
  }).format(new Date(at))
}

/** The document body as plain-text paragraphs (blank lines split them); never parsed as HTML. */
export function bodyParagraphs(body: string | null): string[] {
  if (!body) return []
  return body
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0)
}
