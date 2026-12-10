// The operator pages' client side of `/api/pilot_register/usage…` and the staging pilot action (operator usage
// statistics spec *UI and Interaction Contracts*; #1400): typed reads and writes through the platform API client. A 403
// (a session outside the operator tenant) resolves to `null`, so the page shows its no-access state without the
// platform's "Access denied" toast (lesson `query-error-with-403-status-raises-platform-toast`).
import { apiCallOrThrow, readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { OWN_FORBIDDEN_HEADERS, nullWhenForbidden } from '@vereino/ui'
import type { UsageGroup } from '../lib/staging-pilot'
import type { UsageClubView, UsageList, UsageSort } from '../lib/usage-list'

export type { UsageClubView, UsageGroup, UsageList, UsageSort }

export const USAGE_HREF = '/backend/operator/usage'
const USAGE_API = '/api/pilot_register/usage/clubs'

/** The tag tone of each usage group (status variants only, never `brand`). */
export const GROUP_TONES: Record<UsageGroup, 'success' | 'warning' | 'error' | 'info' | 'neutral'> = {
  awaiting_activation: 'neutral',
  pilot: 'info',
  deciding: 'warning',
  paid: 'success',
  ended: 'neutral',
  no_decision: 'error',
  staging_pilot: 'info',
}

export type UsageListParams = {
  group?: UsageGroup
  counted: 'watched' | 'not_counted'
  q?: string
  sort: UsageSort
  page: number
  pageSize: number
}

function queryString(params: UsageListParams): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== '') search.set(key, String(value))
  return search.toString()
}

export function readUsage(params: UsageListParams): Promise<UsageList | null> {
  return nullWhenForbidden(() =>
    readApiResultOrThrow<UsageList>(`${USAGE_API}?${queryString(params)}`, { headers: OWN_FORBIDDEN_HEADERS }),
  )
}

/** Marks (`true`) or unmarks a staging pilot with a reason and the row's version. */
export async function sendStagingPilot(
  id: string,
  body: { stagingPilot: boolean; reason: string; updatedAt: string },
): Promise<void> {
  await apiCallOrThrow(`/api/pilot_register/pilots/${encodeURIComponent(id)}/staging-pilot`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}
