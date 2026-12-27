'use client'
// The gate of both "Duties" sections of a session page (volunteer duty spec M-D1, S-D1; #1126): the feature check, then
// the club switch, and only then the session read — so a member without the feature or a club with duties off makes no
// call the routes would refuse (AGENTS.md rule for `/club` spot widgets, ISSUE-483). Also the club's time zone, from the
// member profile the session page has already loaded (`people-me`, the same `{ status, profile }` shape), so slot
// windows read in the club zone like the session's own time.
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { FEATURE_CHECK_RETRIES } from '@vereino/ui'
import {
  DUTIES_FEATURE_QUERY_KEY,
  DUTIES_QUERY_KEY,
  DUTIES_STATUS_QUERY_KEY,
  dutiesEnabled,
  fetchOccurrenceDuties,
  holdsFeature,
} from './duties-client'

/** The query key of `people`'s member pages: the same entry, the same `{ status, profile }` shape. */
const MEMBER_PROFILE_QUERY_KEY = ['people-me'] as const

type ProfileLoad = { status: 'ok'; profile: { club?: { timezone?: string } } } | { status: 'not_linked' }

/** The club's IANA zone, or null until the member profile has loaded. */
export function useClubTimeZone(): string | null {
  const profile = useQuery({
    queryKey: MEMBER_PROFILE_QUERY_KEY,
    queryFn: async (): Promise<ProfileLoad> => {
      const call = await apiCall<{ club?: { timezone?: string } }>('/api/people/me')
      if (call.status === 404) return { status: 'not_linked' }
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return { status: 'ok', profile: call.result }
    },
  })
  const load = profile.data
  return load?.status === 'ok' ? (load.profile.club?.timezone ?? null) : null
}

export function useSessionDuties(occurrenceId: string, feature: string) {
  const granted = useQuery({
    queryKey: [DUTIES_FEATURE_QUERY_KEY, feature],
    queryFn: () => holdsFeature(feature),
    retry: FEATURE_CHECK_RETRIES,
  })
  const enabled = useQuery({
    queryKey: [DUTIES_STATUS_QUERY_KEY],
    queryFn: dutiesEnabled,
    enabled: granted.data === true,
    retry: false,
  })
  const view = useQuery({
    queryKey: [DUTIES_QUERY_KEY, occurrenceId],
    queryFn: () => fetchOccurrenceDuties(occurrenceId),
    enabled: granted.data === true && enabled.data === true,
    retry: false,
  })
  return { gateOpen: granted.data === true && enabled.data === true, view }
}
