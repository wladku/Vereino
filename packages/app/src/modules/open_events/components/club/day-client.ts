// The HTTP side of the day and after (open tournaments spec M-OE4, M-OE5, M-OE6; #1114): the start list (the check-in
// page reads the same list), the check-in of one entry (each toggle its own request, retried on a network failure), and
// the standings of a team category. Reads resolve a 403 to `null` (`nullWhenForbidden`, lesson
// `query-error-with-403-status-raises-platform-toast`) and the page shows its no-access state; a refused write comes
// back as an outcome the page shows (409 changed by someone else or check-in closed, 422 invalid places, 404 gone).
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { nullWhenForbidden } from '@vereino/ui'
import { standingsApi, startListApi } from '../../lib/paths'
import type { CategoryStandings, StartList, StartListCategory, StartListEntry } from '../../services/day'
import { ENTRIES_API } from './entries-client'

export type { CategoryStandings, StartList, StartListCategory, StartListEntry }

export const START_LIST_QUERY_KEY = 'open-events-start-list'
export const STANDINGS_QUERY_KEY = 'open-events-standings'

// --- The start list ---

export type StartListLoad = { status: 'ok'; list: StartList } | { status: 'not_found' }

export async function fetchStartList(clubEventId: string): Promise<StartListLoad> {
  const call = await apiCall<StartList>(startListApi(clubEventId))
  if (call.status === 404) return { status: 'not_found' }
  if (!call.ok || !call.result || !Array.isArray(call.result.categories)) throw new Error(String(call.status))
  return { status: 'ok', list: call.result }
}

export function useStartList(clubEventId: string) {
  return useQuery({
    queryKey: [START_LIST_QUERY_KEY, clubEventId],
    queryFn: () => nullWhenForbidden(() => fetchStartList(clubEventId)),
  })
}

// --- Check-in ---

export type CheckInOutcome =
  | { status: 'ok'; checkedInAt: string | null; checkedInPlayers: number | null; updatedAt: string }
  /** Changed by someone else (`optimistic_lock_conflict`) or no longer accepted (`entry_state_conflict`). */
  | { status: 'conflict' }
  /** 409 `check_in_closed`: outside the day before the event to the day after it ends. */
  | { status: 'closed' }
  | { status: 'not_found' }
  /** The request never got an answer after its retries: the row keeps its "not saved" mark. */
  | { status: 'error' }

type CheckInAnswer = {
  ok?: boolean
  checkedInAt?: string | null
  checkedInPlayers?: number | null
  updatedAt?: string
  code?: string
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })

/**
 * Saves one entry's check-in. A weak connection on the pitch: a request that fails without an answer (or with a 5xx)
 * is sent again up to `attempts` times with a growing pause; a refusal is returned at once.
 */
export async function saveCheckIn(
  id: string,
  body: { arrived: boolean; players?: number | null; updatedAt: string },
  options: { attempts?: number; pauseMs?: number } = {},
): Promise<CheckInOutcome> {
  const attempts = options.attempts ?? 3
  const pause = options.pauseMs ?? 800
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let call: { ok: boolean; status: number; result?: CheckInAnswer | null } | null = null
    try {
      call = await apiCall<CheckInAnswer>(`${ENTRIES_API}/${encodeURIComponent(id)}/check-in`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    } catch {
      call = null
    }
    if (call && call.status < 500) return checkInOutcome(call)
    if (attempt < attempts) await wait(pause * attempt)
  }
  return { status: 'error' }
}

function checkInOutcome(call: { ok: boolean; status: number; result?: CheckInAnswer | null }): CheckInOutcome {
  const result = call.result
  if (call.ok && result?.ok && typeof result.updatedAt === 'string') {
    return {
      status: 'ok',
      checkedInAt: result.checkedInAt ?? null,
      checkedInPlayers: result.checkedInPlayers ?? null,
      updatedAt: result.updatedAt,
    }
  }
  if (call.status === 409 && result?.code === 'check_in_closed') return { status: 'closed' }
  if (call.status === 409) return { status: 'conflict' }
  if (call.status === 404) return { status: 'not_found' }
  return { status: 'error' }
}

// --- Standings ---

export type StandingsLoad = { status: 'ok'; standings: CategoryStandings } | { status: 'not_found' }

export async function fetchStandings(categoryId: string): Promise<StandingsLoad> {
  const call = await apiCall<CategoryStandings>(standingsApi(categoryId))
  if (call.status === 404) return { status: 'not_found' }
  if (!call.ok || !call.result || !Array.isArray(call.result.teams)) throw new Error(String(call.status))
  return { status: 'ok', standings: call.result }
}

export function useStandings(categoryId: string) {
  return useQuery({
    queryKey: [STANDINGS_QUERY_KEY, categoryId],
    queryFn: () => nullWhenForbidden(() => fetchStandings(categoryId)),
  })
}

export type StandingsOutcome =
  | { status: 'ok'; standings: CategoryStandings }
  | { status: 'conflict' }
  | { status: 'invalid' }
  | { status: 'not_found' }
  | { status: 'error' }

export async function saveStandings(
  categoryId: string,
  body: { places: { entryId: string; place: number }[]; published: boolean; updatedAt: string | null },
): Promise<StandingsOutcome> {
  let call: { ok: boolean; status: number; result?: (CategoryStandings & { code?: string }) | null }
  try {
    call = await apiCall<CategoryStandings & { code?: string }>(standingsApi(categoryId), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    return { status: 'error' }
  }
  if (call.ok && call.result && Array.isArray(call.result.teams)) return { status: 'ok', standings: call.result }
  if (call.status === 409) return { status: 'conflict' }
  if (call.status === 422 || call.status === 400) return { status: 'invalid' }
  if (call.status === 404) return { status: 'not_found' }
  return { status: 'error' }
}

/** A place typed in a field: a whole number from 1, or null for an empty field (the team is not placed). */
export function placeFromText(text: string): number | null | 'invalid' {
  const trimmed = text.trim()
  if (!trimmed) return null
  if (!/^\d{1,3}$/.test(trimmed)) return 'invalid'
  const value = Number(trimmed)
  return value >= 1 ? value : 'invalid'
}
