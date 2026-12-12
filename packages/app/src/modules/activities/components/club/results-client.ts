'use client'
// The client of the competition results (any-discipline spec REQ-AD08, REQ-AD09; #1503): the read of a session's results
// (every result for its staff, own and wards' results for a member) and the coach's save against the session version.
import { useQuery } from '@tanstack/react-query'
import { apiCall, apiCallOrThrow, withScopedApiRequestHeaders } from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { OWN_FORBIDDEN_STATE } from '../client-helpers'

export type CompetitionResultItem = {
  personId: string
  personName: string | null
  place: number | null
  value: string | null
  updatedAt: string
}

export type CompetitionResults = {
  readAs: 'staff' | 'member'
  occurrenceUpdatedAt: string
  items: CompetitionResultItem[]
}

export const RESULTS_QUERY_KEY = 'activities-competition-results'

function resultsUrl(id: string): string {
  return `/api/activities/occurrences/${encodeURIComponent(id)}/results`
}

class ResultsLoadError extends Error {}

/** The session's results; null when the reader may not read them (404). `enabled: false` makes no request. */
export function useCompetitionResults(id: string, enabled = true) {
  return useQuery({
    queryKey: [RESULTS_QUERY_KEY, id],
    enabled,
    queryFn: async (): Promise<CompetitionResults | null> => {
      const call = await apiCall<CompetitionResults>(resultsUrl(id), OWN_FORBIDDEN_STATE)
      if (call.status === 404 || call.status === 403) return null
      if (!call.ok || !call.result) throw new ResultsLoadError(String(call.status))
      return call.result
    },
  })
}

/** Replaces the session's results (rows left out are cleared), against the session version `lockToken`. */
export async function saveCompetitionResults(
  id: string,
  items: Array<{ personId: string; place: number | null; value: string | null }>,
  errorMessage: string,
  lockToken: string,
): Promise<CompetitionResults | null> {
  const call = await withScopedApiRequestHeaders(buildOptimisticLockHeader(lockToken), () =>
    apiCallOrThrow<CompetitionResults>(
      resultsUrl(id),
      { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }) },
      { errorMessage },
    ),
  )
  return call.result ?? null
}

/** "2. miejsce · 0:41,27": the place and the value of a result, whichever were recorded. */
export function resultText(
  t: (key: string, params?: Record<string, string | number>) => string,
  result: { place: number | null; value: string | null },
): string {
  return [result.place !== null ? t('activities.results.placeText', { place: result.place }) : null, result.value]
    .filter((part): part is string => Boolean(part))
    .join(' · ')
}
