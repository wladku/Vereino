'use client'
// Whether the signed-in user holds a feature (wildcard-aware, through the platform's feature check): `groups.manage`
// for the add, end and delete actions, `people.view` for the roster's links to the person record (a coach has no
// `people.view`). Only hides what the server would refuse anyway; authorization stays on the routes and commands
// (the scope as well: a coordinator manages only the groups of their sections). A refused check grants nothing; a
// failed one (5xx, no answer) throws, so the query retries it instead of caching "not granted" (#2037).
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { FEATURE_CHECK_RETRIES, grantedFromFeatureCheck, grantsFeature } from '@vereino/ui'

export function useHasFeature(feature: string): boolean {
  const query = useQuery({
    queryKey: ['feature-check', feature],
    staleTime: 5 * 60 * 1000,
    retry: FEATURE_CHECK_RETRIES,
    queryFn: async () => {
      const call = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ features: [feature] }),
      })
      return grantsFeature(grantedFromFeatureCheck(call), feature)
    },
  })
  return query.data === true
}

export function useCanManageGroups(): boolean {
  return useHasFeature('groups.manage')
}
