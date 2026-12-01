'use client'
// The club administrator's read of the own club's pilot (`GET /api/pilot_register/club-status`; pilot register spec
// REQ-PR09, REQ-PR10; #995), shared by the panel banner and the club settings' "Pilot" section (one query key, one
// request per page). A 403 (a caller without `club_core.manage`) resolves to `null` without the platform's "Access
// denied" toast (lesson `query-error-with-403-status-raises-platform-toast`); so does a club without a counted pilot.
import { useQuery } from '@tanstack/react-query'
import { readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { OWN_FORBIDDEN_HEADERS, nullWhenForbidden } from '@vereino/ui'
import type { ClubStatusView } from '../lib/club-status'

export type { ClubStatusView }

export const CLUB_STATUS_API = '/api/pilot_register/club-status'
const QUERY_KEY = ['pilot_register-club-status'] as const

export async function readClubPilot(): Promise<ClubStatusView | null> {
  const answer = await nullWhenForbidden(() =>
    readApiResultOrThrow<{ pilot: ClubStatusView | null }>(CLUB_STATUS_API, { headers: OWN_FORBIDDEN_HEADERS }),
  )
  return answer?.pilot ?? null
}

export function useClubPilot() {
  return useQuery({ queryKey: QUERY_KEY, queryFn: readClubPilot, retry: false, staleTime: 60_000 })
}

/** A calendar date (`YYYY-MM-DD`) in the viewer's language. */
export function formatPilotDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
}

/** A first paid month in the viewer's language (`May 2027`). */
export function formatPilotMonth(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  )
}
