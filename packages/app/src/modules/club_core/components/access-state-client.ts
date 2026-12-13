'use client'
// The club administrator's read of the own club's access state (`GET /api/club_core/access-state`; club access state
// spec REQ-AS02; #1529), shared by the panel banner and the club settings' access section (one query key, one request
// per page). A 403 (a caller without `club_core.manage`) resolves to `null` without the platform's "Access denied"
// toast (lesson `query-error-with-403-status-raises-platform-toast`); so does a club without a state.
import { useQuery } from '@tanstack/react-query'
import { readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { OWN_FORBIDDEN_HEADERS, nullWhenForbidden } from '@vereino/ui'
import type { ClubAccessStateView } from '../lib/access-state'

export type { ClubAccessStateView }

export const ACCESS_STATE_API = '/api/club_core/access-state'
const QUERY_KEY = ['club_core-access-state'] as const

export async function readClubAccessState(): Promise<ClubAccessStateView | null> {
  const answer = await nullWhenForbidden(() =>
    readApiResultOrThrow<{ accessState: ClubAccessStateView | null }>(ACCESS_STATE_API, {
      headers: OWN_FORBIDDEN_HEADERS,
    }),
  )
  return answer?.accessState ?? null
}

export function useClubAccessState() {
  return useQuery({ queryKey: QUERY_KEY, queryFn: readClubAccessState, retry: false, staleTime: 60_000 })
}

/** A calendar date (`YYYY-MM-DD`) in the viewer's language. */
export function formatAccessDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
}

/** A first paid month in the viewer's language (`May 2027`). */
export function formatAccessMonth(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  )
}
