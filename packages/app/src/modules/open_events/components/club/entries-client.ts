// The HTTP side of the organiser's entries pages (open tournaments spec M-OE1 tile, M-OE3, B-OE1, REQ-OE07…REQ-OE09;
// #1112): the list of entries by event, category, tab or state, one entry, the Today summary, the decisions accept,
// waiting list, reject and withdraw for the entrant (each sending the `updatedAt` it was read with), and the entry added
// by hand. Reads resolve a 403 to `null` (`nullWhenForbidden`, lesson `query-error-with-403-status-raises-platform-toast`)
// and the page shows its no-access state; a refused decision comes back as an outcome the page shows (409 changed by
// someone else, 409 `category_full`, 404 gone) instead of a thrown error. Authorization stays on the routes.
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { grantsFeature, nullWhenForbidden } from '@vereino/ui'
import type { EntryFieldsInput } from '../../data/validators'
import type { FeeState, FeeTier } from '../../lib/fees'
import type { EntryKind, EntryState, EntryTab } from '../../lib/states'
import type {
  EntryCategorySummary,
  EntryDetail,
  EntryList,
  EntryListItem,
  EntrySummary,
} from '../../services/entry-views'

export type { EntryCategorySummary, EntryDetail, EntryList, EntryListItem, EntryKind, EntryState, EntryTab, FeeTier }

export type Translate = (key: string, params?: Record<string, string | number>) => string

export const ENTRIES_API = '/api/open_events/entries'
export const ENTRIES_QUERY_KEY = 'open-events-entries'
export const ENTRY_QUERY_KEY = 'open-events-entry'
export const ENTRIES_SUMMARY_QUERY_KEY = 'open-events-entries-summary'

const MANAGE_FEATURE = 'open_events.entries.manage'

// --- The list ---

export type EntryFilters = {
  clubEventId?: string | null
  categoryId?: string | null
  tab?: EntryTab | null
  state?: EntryState | null
  feeTierClaim?: FeeTier | null
  /** DD-OE09 (#1113): with `tab: 'closed'` and `paid`, the "Paid fees of cancelled entries" list. */
  feeState?: FeeState | null
  q?: string
  page?: number
  pageSize?: number
}

export function entriesUrl(filters: EntryFilters): string {
  const params = new URLSearchParams()
  if (filters.clubEventId) params.set('clubEventId', filters.clubEventId)
  if (filters.categoryId) params.set('categoryId', filters.categoryId)
  if (filters.tab) params.set('tab', filters.tab)
  if (filters.state) params.set('state', filters.state)
  if (filters.feeTierClaim) params.set('feeTierClaim', filters.feeTierClaim)
  if (filters.feeState) params.set('feeState', filters.feeState)
  const q = filters.q?.trim()
  if (q) params.set('q', q)
  params.set('page', String(filters.page ?? 1))
  params.set('pageSize', String(filters.pageSize ?? 100))
  return `${ENTRIES_API}?${params.toString()}`
}

/** The list, or `not_found` (an event the caller does not organise answers 404, D-034). */
export type EntryListLoad = { status: 'ok'; list: EntryList } | { status: 'not_found' }

export async function fetchEntries(filters: EntryFilters): Promise<EntryListLoad> {
  const call = await apiCall<EntryList>(entriesUrl(filters))
  if (call.status === 404) return { status: 'not_found' }
  if (!call.ok || !call.result || !Array.isArray(call.result.items)) throw new Error(String(call.status))
  return { status: 'ok', list: call.result }
}

/** `null` for a caller refused by the route (403): the page shows its no-access state, never the platform toast. */
export function useEntries(filters: EntryFilters, extraKey: readonly unknown[] = []) {
  return useQuery({
    queryKey: [ENTRIES_QUERY_KEY, filters, ...extraKey],
    queryFn: () => nullWhenForbidden(() => fetchEntries(filters)),
  })
}

export const ENTRY_TABS_ORDER: readonly EntryTab[] = ['new', 'waiting', 'accepted', 'closed']

export function tabFromParam(value: string | null): EntryTab {
  return ENTRY_TABS_ORDER.find((tab) => tab === value) ?? 'new'
}

/** Whether a category has no free place left (no limit: never full). */
export function categoryIsFull(category: Pick<EntryCategorySummary, 'places' | 'taken'>): boolean {
  return category.places !== null && category.taken >= category.places
}

/** "x / places", or "x" for a category without a limit. */
export function placesLabel(category: Pick<EntryCategorySummary, 'places' | 'taken'>): string {
  return category.places === null ? String(category.taken) : `${String(category.taken)} / ${String(category.places)}`
}

// --- One entry ---

export type EntryLoad = { status: 'ok'; entry: EntryDetail } | { status: 'not_found' }

export async function fetchEntry(id: string): Promise<EntryLoad> {
  const call = await apiCall<EntryDetail>(`${ENTRIES_API}/${encodeURIComponent(id)}`)
  if (call.status === 404) return { status: 'not_found' }
  if (!call.ok || !call.result) throw new Error(String(call.status))
  return { status: 'ok', entry: call.result }
}

export function useEntry(id: string) {
  return useQuery({
    queryKey: [ENTRY_QUERY_KEY, id],
    queryFn: () => nullWhenForbidden(() => fetchEntry(id)),
  })
}

// --- The Today summary (M-OE1 tile) ---

/**
 * The new and waiting entries of the events the caller organises; `null` for a caller without
 * `open_events.entries.manage`. The `/club` Today spot does not enforce a widget's `features`, so the platform feature
 * check runs first and such a caller makes no read of the summary (#483, lesson
 * `club-spot-widgets-hide-themselves-when-refused`).
 */
export function useEntrySummary() {
  return useQuery({
    queryKey: [ENTRIES_SUMMARY_QUERY_KEY],
    retry: 1,
    queryFn: async (): Promise<EntrySummary | null> => {
      const check = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ features: [MANAGE_FEATURE] }),
      })
      const granted = check.ok && Array.isArray(check.result?.granted) ? check.result.granted.map(String) : []
      if (!grantsFeature(granted, MANAGE_FEATURE)) return null
      return nullWhenForbidden(async () => {
        const call = await apiCall<EntrySummary>('/api/open_events/summary')
        if (!call.ok || typeof call.result?.newEntries !== 'number' || typeof call.result.waiting !== 'number') {
          throw new Error(String(call.status))
        }
        return call.result
      })
    },
  })
}

// --- The decisions ---

export type DecisionOutcome =
  | { status: 'ok'; state: EntryState; updatedAt: string; waitingNumber: number | null }
  /** Changed by someone else (`optimistic_lock_conflict`) or decided meanwhile (`entry_state_conflict`). */
  | { status: 'conflict' }
  /** 409 `category_full`: the organiser may confirm accepting beyond the places. */
  | { status: 'full' }
  | { status: 'not_found' }
  /** A refusal the sheet names (`event_cancelled`, `event_started`, a reason too long). */
  | { status: 'invalid'; code: string | null }
  | { status: 'error' }

type DecisionAnswer = {
  ok?: boolean
  state?: EntryState
  updatedAt?: string
  waitingNumber?: number | null
  code?: string
}

export function decisionOutcome(call: {
  ok: boolean
  status: number
  result?: DecisionAnswer | null
}): DecisionOutcome {
  const result = call.result
  if (call.ok && result?.state && result.updatedAt) {
    return {
      status: 'ok',
      state: result.state,
      updatedAt: result.updatedAt,
      waitingNumber: result.waitingNumber ?? null,
    }
  }
  const code = typeof result?.code === 'string' ? result.code : null
  if (call.status === 409 && code === 'category_full') return { status: 'full' }
  if (call.status === 409 && (code === 'optimistic_lock_conflict' || code === 'entry_state_conflict' || !code)) {
    return { status: 'conflict' }
  }
  if (call.status === 404) return { status: 'not_found' }
  if (call.status === 400 || call.status === 409 || call.status === 422) return { status: 'invalid', code }
  return { status: 'error' }
}

async function decide(
  id: string,
  action: 'accept' | 'waiting' | 'reject' | 'withdraw' | 'fee' | 'fee/cancel',
  body: Record<string, unknown>,
): Promise<DecisionOutcome> {
  let call
  try {
    call = await apiCall<DecisionAnswer>(`${ENTRIES_API}/${encodeURIComponent(id)}/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    return { status: 'error' }
  }
  return decisionOutcome(call)
}

/** Accepts with the tier the organiser confirmed (DD-OE10, #1113); `overLimit` once they confirmed beyond places. */
export function acceptEntry(
  id: string,
  updatedAt: string,
  overLimit = false,
  feeTier: FeeTier | null = null,
): Promise<DecisionOutcome> {
  return decide(id, 'accept', {
    updatedAt,
    ...(overLimit ? { overLimit: true } : {}),
    ...(feeTier ? { feeTier } : {}),
  })
}

/** "Paid in cash" / "Paid by transfer" (DD-OE09, #1113): the day the money arrived. */
export function recordFee(
  id: string,
  method: 'cash' | 'transfer',
  paidOn: string,
  updatedAt: string,
): Promise<DecisionOutcome> {
  return decide(id, 'fee', { method, paidOn, updatedAt })
}

/** BR-OE8: cancels the due fee of an entry withdrawn after the deadline. */
export function cancelFee(id: string, updatedAt: string): Promise<DecisionOutcome> {
  return decide(id, 'fee/cancel', { updatedAt })
}

export function waitEntry(id: string, updatedAt: string): Promise<DecisionOutcome> {
  return decide(id, 'waiting', { updatedAt })
}

export function rejectEntry(id: string, reason: string, updatedAt: string): Promise<DecisionOutcome> {
  return decide(id, 'reject', { reason, updatedAt })
}

export function withdrawEntry(id: string, updatedAt: string): Promise<DecisionOutcome> {
  return decide(id, 'withdraw', { updatedAt })
}

// --- Added by hand (REQ-OE09) ---

export type AddOutcome =
  | { status: 'ok'; id: string }
  | { status: 'not_found' }
  /** A refusal: the business code (null for a structural one) and the fields the API named. */
  | { status: 'invalid'; code: string | null; fields: string[] }
  | { status: 'error' }

type AddAnswer = {
  ok?: boolean
  id?: string
  code?: unknown
  field?: unknown
  fieldErrors?: unknown
  details?: unknown
}

/** The fields an error body names: `fieldErrors` keys, `field`, and the paths of a structural (zod) refusal. */
export function addErrorFields(body: AddAnswer | null | undefined): string[] {
  if (!body) return []
  const fields = new Set<string>()
  const strip = (path: string) => path.replace(/^entry\./, '')
  if (body.fieldErrors && typeof body.fieldErrors === 'object') {
    for (const key of Object.keys(body.fieldErrors)) fields.add(strip(key))
  }
  if (typeof body.field === 'string') fields.add(strip(body.field))
  if (Array.isArray(body.details)) {
    for (const issue of body.details) {
      const path = (issue as { path?: unknown } | null)?.path
      if (Array.isArray(path) && path.length > 0) fields.add(strip(path.map(String).join('.')))
    }
  }
  return [...fields]
}

export async function addEntry(
  clubEventId: string,
  entry: EntryFieldsInput,
  locale: string | null,
): Promise<AddOutcome> {
  let call
  try {
    call = await apiCall<AddAnswer>(ENTRIES_API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ clubEventId, entry, agreedByPhone: true, locale }),
    })
  } catch {
    return { status: 'error' }
  }
  const result = call.result
  if (call.ok && result?.ok && typeof result.id === 'string') return { status: 'ok', id: result.id }
  if (call.status === 404) return { status: 'not_found' }
  if (call.status === 400 || call.status === 409 || call.status === 422) {
    return {
      status: 'invalid',
      code: typeof result?.code === 'string' ? result.code : null,
      fields: addErrorFields(result),
    }
  }
  return { status: 'error' }
}

// --- Formatting ---

/** An instant as a date in a zone. */
export function instantDateLabel(value: string | null, locale: string, timeZone: string): string {
  if (!value) return ''
  const at = new Date(value)
  if (Number.isNaN(at.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone }).format(at)
  } catch {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(at)
  }
}
