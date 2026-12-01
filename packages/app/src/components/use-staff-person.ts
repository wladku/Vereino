'use client'
// The person linked to the signed-in panel user (navigation spec REQ-N04; #260), read once per session from
// `GET /api/people/me` and shared by the top-bar link "Member interface" and the dashboard greeting. `null` while it
// loads, on an error or on 404 `person_not_linked`: then the link is not rendered and the greeting has no name. An
// account without `people.self` (the pilot register's operator, #993) answers 403: no person either, and the read sends
// `OWN_FORBIDDEN_HEADERS` so the platform raises no "Access denied" toast for it (lesson
// `query-error-with-403-status-raises-platform-toast`).
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { OWN_FORBIDDEN_HEADERS } from '@vereino/ui'

export const STAFF_PERSON_QUERY_KEY = ['vereino', 'backend', 'people-me'] as const

export type StaffPerson = { firstName: string }

async function readStaffPerson(): Promise<StaffPerson | null> {
  const call = await apiCall<{ person?: { firstName?: unknown } }>('/api/people/me', { headers: OWN_FORBIDDEN_HEADERS })
  if (call.status === 404 || call.status === 403) return null
  const firstName = call.result?.person?.firstName
  if (!call.ok || typeof firstName !== 'string') throw new Error(`people/me ${String(call.status)}`)
  return { firstName }
}

/** The linked person, `undefined` until the read answers, `null` when the account is linked to no person. */
export function useStaffPerson(): { person: StaffPerson | null | undefined; loading: boolean } {
  const query = useQuery({
    queryKey: STAFF_PERSON_QUERY_KEY,
    queryFn: readStaffPerson,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
    refetchOnWindowFocus: false,
  })
  return { person: query.isError ? null : query.data, loading: query.isPending }
}
