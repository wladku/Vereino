'use client'
// The phone client of coach-to-coach cover requests (coach substitutions spec *UI and Interaction Contracts*; #1581):
// the reads `GET /api/activities/cover-requests` (`for=me|confirm`, one session) and `…/{id}`, and the writes ask,
// accept, confirm, decline and withdraw. A refused read (403: `for=confirm` without a coordinator grant; 404: not a
// reader) never reaches react-query as an error, so the platform's "Access denied" toast stays away (AGENTS.md).
import { useQuery } from '@tanstack/react-query'
import { apiCall, apiCallOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import type { CoverConfirmationRule, CoverRequestStatus } from '../../lib/cover-requests'
import { OWN_FORBIDDEN_STATE } from '../client-helpers'

export const COVER_REQUESTS_QUERY_KEY = 'activities-cover-requests'

export type CoverRole = 'requester' | 'acceptor' | 'confirmer' | 'candidate'

export type CoverRequestView = {
  id: string
  occurrenceId: string
  status: CoverRequestStatus
  note: string | null
  requestedByPersonId: string
  requestedByName: string | null
  acceptedByPersonId: string | null
  acceptedByName: string | null
  acceptedAt: string | null
  decidedAt: string | null
  role: CoverRole
  rule: CoverConfirmationRule
  deadline: string
  createdAt: string
  updatedAt: string
  occurrence: {
    id: string
    status: string
    activityName: string | null
    groupName: string | null
    sectionName: string | null
    placeName: string | null
    occurrenceDate: string
    startAt: string
    endAt: string
  }
}

type CoverPage = { items: CoverRequestView[]; total: number }

export type CoverListLoad = { status: 'ok'; items: CoverRequestView[] } | { status: 'forbidden' }

export type CoverLoad = { status: 'ok'; request: CoverRequestView } | { status: 'not_found' }

class CoverLoadError extends Error {}

/** `for=me` or `for=confirm`, optionally one session; 403/404 read as "forbidden" (nothing to show). */
export function useCoverRequests(view: 'me' | 'confirm', occurrenceId: string | null, enabled = true) {
  return useQuery({
    queryKey: [COVER_REQUESTS_QUERY_KEY, 'list', view, occurrenceId],
    enabled,
    queryFn: async (): Promise<CoverListLoad> => {
      const params = new URLSearchParams({ for: view, pageSize: '50' })
      if (occurrenceId) params.set('occurrenceId', occurrenceId)
      const call = await apiCall<CoverPage>(`/api/activities/cover-requests?${params.toString()}`, OWN_FORBIDDEN_STATE)
      if (call.status === 403 || call.status === 404) return { status: 'forbidden' }
      if (!call.ok || !call.result) throw new CoverLoadError(String(call.status))
      return { status: 'ok', items: call.result.items }
    },
  })
}

/** One request; a caller who is not a reader (or another club's id) gets "not found". */
export function useCoverRequest(id: string) {
  return useQuery({
    queryKey: [COVER_REQUESTS_QUERY_KEY, 'one', id],
    queryFn: async (): Promise<CoverLoad> => {
      const call = await apiCall<CoverRequestView>(
        `/api/activities/cover-requests/${encodeURIComponent(id)}`,
        OWN_FORBIDDEN_STATE,
      )
      if (call.status === 404 || call.status === 403) return { status: 'not_found' }
      if (!call.ok || !call.result) throw new CoverLoadError(String(call.status))
      return { status: 'ok', request: call.result }
    },
  })
}

/** The session's coach asks for cover (BR-CS1). */
export async function askForCover(occurrenceId: string, note: string, errorMessage: string): Promise<void> {
  await apiCallOrThrow(
    `/api/activities/occurrences/${encodeURIComponent(occurrenceId)}/cover-requests`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ note: note.trim() || null }),
    },
    { errorMessage },
  )
}

export type CoverAction = 'accept' | 'confirm' | 'decline' | 'withdraw'

/** A decision on a request against the version the page showed. */
export async function decideCover(
  id: string,
  action: CoverAction,
  updatedAt: string,
  errorMessage: string,
): Promise<{ status: CoverRequestStatus }> {
  const call = await apiCallOrThrow<{ status: CoverRequestStatus }>(
    `/api/activities/cover-requests/${encodeURIComponent(id)}/${action}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ updatedAt }),
    },
    { errorMessage },
  )
  return { status: call.result?.status ?? 'open' }
}

/** The page of one request (offer, confirmation). */
export function coverRequestHref(id: string): string {
  return `/club/cover-requests/${encodeURIComponent(id)}`
}

const COVER_FEATURES = ['activities.coach'] as const

function grants(granted: readonly string[], feature: string): boolean {
  return granted.some(
    (entry) => entry === '*' || entry === feature || (entry.endsWith('.*') && feature.startsWith(entry.slice(0, -1))),
  )
}

/** Whether the signed-in user holds `activities.coach` (the cover routes' feature), asked before the first read. */
function useCoverFeature(enabled: boolean): boolean {
  const query = useQuery({
    queryKey: ['feature-check', ...COVER_FEATURES],
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const call = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ features: COVER_FEATURES }),
      })
      return call.ok && Array.isArray(call.result?.granted) ? call.result.granted.map(String) : []
    },
  })
  return grants(query.data ?? [], 'activities.coach')
}

/**
 * The cover requests Today shows (UI row "Today tile"): `for=me` for a person with a staff context, `for=confirm` only
 * for a coordinator or an administrator — and only after the feature check, so Today makes no call that answers 403.
 */
export function useTodayCoverRequests(contexts: readonly string[]) {
  const staff = contexts.some((context) => context === 'coach' || context === 'coordinator' || context === 'club_admin')
  const confirms = contexts.some((context) => context === 'coordinator' || context === 'club_admin')
  const feature = useCoverFeature(staff)
  const mine = useCoverRequests('me', null, staff && feature)
  const toConfirm = useCoverRequests('confirm', null, confirms && feature)
  const items = (load: CoverListLoad | undefined) => (load?.status === 'ok' ? load.items : [])
  return { mine: items(mine.data), toConfirm: items(toConfirm.data) }
}
