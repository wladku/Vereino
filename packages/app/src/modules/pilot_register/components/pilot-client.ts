// The operator pages' client side of `/api/pilot_register/pilots…` (pilot register spec *UI and Interaction
// Contracts*; #993): typed reads and writes through the platform API client. A 403 (a session outside the operator
// tenant, a superadmin included) resolves to `null` so the page renders its no-access state without the platform's
// "Access denied" toast (lesson `query-error-with-403-status-raises-platform-toast`).
import { apiCallOrThrow, readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { OWN_FORBIDDEN_HEADERS, nullWhenForbidden } from '@vereino/ui'
import type { PilotHistory, PilotDetail } from '../services/register'
import type { PilotList, PilotView } from '../lib/pilot-view'
import type { SnapshotView, TierList, TierView } from '../services/snapshots'
import type { LapseStage } from '../lib/lapse'
import type { PilotStatus } from '../lib/status'
import { PILOTS_HREF } from '../lib/operator-landing'
import type { UsageGroup } from '../lib/staging-pilot'
import type { UsageList, UsageListItem, UsageListSet, UsageListSort } from '../lib/usage-list'
import type { UsageGranularity } from '../lib/usage-detail'
import type { SummaryPeriodKind } from '../lib/usage-summary'
import type { UsageDetail, UsageSummary } from '../services/usage'

export type { PilotDetail, PilotHistory, PilotList, PilotView, PilotStatus, SnapshotView, TierList, TierView }

export { PILOTS_HREF }
const API = '/api/pilot_register/pilots'
const OWN_FORBIDDEN: RequestInit = { headers: OWN_FORBIDDEN_HEADERS }

/** The tag tone of each status (never the `brand` variant). */
export const STATUS_TONES: Record<PilotStatus, 'success' | 'warning' | 'error' | 'info' | 'neutral'> = {
  awaiting_activation: 'neutral',
  pilot: 'info',
  deciding: 'warning',
  paid: 'success',
  ended: 'neutral',
  no_decision: 'error',
}

/** Phase 4 (#1027): the tone of a lapse stage (status variants only, never `brand`). */
export const LAPSE_TONES: Record<LapseStage, 'warning' | 'error'> = {
  grace: 'warning',
  read_only: 'error',
  due_for_deletion: 'error',
}

/** The HTTP status of a failed API call, when the client attached one. */
export function errorStatus(error: unknown): number | null {
  const status = (error as { status?: unknown } | null)?.status
  return typeof status === 'number' ? status : null
}

/** The coded error of a failed API call (`version_conflict`, `pilot_invalid_transition` …), when the body carried one. */
export function errorCode(error: unknown): string | null {
  const record = error as { code?: unknown; body?: { code?: unknown } } | null
  const code = record?.code ?? record?.body?.code
  return typeof code === 'string' ? code : null
}

export type PilotListParams = {
  status?: PilotStatus
  lapseStage?: LapseStage
  endingWithinDays?: number
  counted: 'true' | 'false' | 'all'
  q?: string
  page: number
  pageSize: number
}

function queryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== '') search.set(key, String(value))
  return search.toString()
}

export function readPilots(params: PilotListParams): Promise<PilotList | null> {
  return nullWhenForbidden(() => readApiResultOrThrow<PilotList>(`${API}?${queryString(params)}`, OWN_FORBIDDEN))
}

export function readPilot(id: string): Promise<PilotDetail | null> {
  return nullWhenForbidden(() => readApiResultOrThrow<PilotDetail>(`${API}/${encodeURIComponent(id)}`, OWN_FORBIDDEN))
}

export function readHistory(id: string, page: number): Promise<PilotHistory | null> {
  return nullWhenForbidden(() =>
    readApiResultOrThrow<PilotHistory>(
      `${API}/${encodeURIComponent(id)}/history?page=${String(page)}&pageSize=20`,
      OWN_FORBIDDEN,
    ),
  )
}

export type PilotAction = 'edit' | 'mark-paid' | 'extend' | 'end' | 'staging-pilot'

/** Sends one operator write; `edit` is the row's `PUT`, the others their `POST` action. */
export async function sendPilotAction(id: string, action: PilotAction, body: Record<string, unknown>): Promise<void> {
  const base = `${API}/${encodeURIComponent(id)}`
  await apiCallOrThrow(action === 'edit' ? base : `${base}/${action}`, {
    method: action === 'edit' ? 'PUT' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** A date `YYYY-MM-DD` in the viewer's locale (the calendar date itself, no time zone shift). */
export function formatDay(value: string | null, locale: string): string {
  if (!value) return '—'
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(locale, { timeZone: 'UTC', dateStyle: 'medium' })
}

/** A first day of a month as "May 2027" in the viewer's locale. */
export function formatMonth(value: string | null, locale: string): string {
  if (!value) return '—'
  const [year, month] = value.slice(0, 7).split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(locale, {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  })
}

// --- Size tiers (phase 2, REQ-PR07; #994) ---

export const TIERS_HREF = `${PILOTS_HREF}/tiers`
const TIERS_API = '/api/pilot_register/tiers'

export function readTiers(): Promise<TierList | null> {
  return nullWhenForbidden(() => readApiResultOrThrow<TierList>(`${TIERS_API}?pageSize=100`, OWN_FORBIDDEN))
}

export type TierWrite =
  | { kind: 'create'; label: string; minActivePlayers: number }
  | { kind: 'update'; id: string; updatedAt: string; label: string; minActivePlayers: number }
  | { kind: 'delete'; id: string; updatedAt: string }

const TIER_METHODS = { create: 'POST', update: 'PUT', delete: 'DELETE' } as const

/** Sends one tier write; a change or deletion carries the tier's `updatedAt`. */
export async function sendTier(write: TierWrite): Promise<void> {
  const { kind, ...body } = write
  await apiCallOrThrow(TIERS_API, {
    method: TIER_METHODS[kind],
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

// --- Usage statistics (operator usage statistics, #1396) ---

export const USAGE_HREF = '/backend/operator/usage'
const USAGE_API = '/api/pilot_register/usage/clubs'

export type UsageListParams = {
  counted: UsageListSet
  group?: UsageGroup
  /** Phase 2 (#1397): only quiet clubs (`true`) or only the others (`false`). */
  quiet?: 'true' | 'false'
  q?: string
  sort: UsageListSort
  dir: 'asc' | 'desc'
  page: number
  pageSize: number
}

export type { UsageGroup, UsageList, UsageListItem, UsageListSet, UsageListSort }

export function readUsage(params: UsageListParams): Promise<UsageList | null> {
  return nullWhenForbidden(() => readApiResultOrThrow<UsageList>(`${USAGE_API}?${queryString(params)}`, OWN_FORBIDDEN))
}

// --- Phase 2 (#1397): the comparison and the club detail ---

export const USAGE_SUMMARY_HREF = `${USAGE_HREF}/summary`

export type { SummaryPeriodKind, UsageDetail, UsageGranularity, UsageSummary }

/** The club's usage page. */
export function usageDetailHref(pilotId: string): string {
  return `${USAGE_HREF}/${pilotId}`
}

export function readUsageSummary(params: { period: SummaryPeriodKind; month?: string }): Promise<UsageSummary | null> {
  return nullWhenForbidden(() =>
    readApiResultOrThrow<UsageSummary>(`/api/pilot_register/usage/summary?${queryString(params)}`, OWN_FORBIDDEN),
  )
}

export function readUsageDetail(
  pilotId: string,
  params: { from?: string; to?: string; granularity: UsageGranularity },
): Promise<UsageDetail | null> {
  return nullWhenForbidden(() =>
    readApiResultOrThrow<UsageDetail>(`${USAGE_API}/${pilotId}?${queryString(params)}`, OWN_FORBIDDEN),
  )
}
