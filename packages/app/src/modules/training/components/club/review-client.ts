// The HTTP side of the coordinator's review of outlines (season plan and inspection pack spec phase 3, *UI/UX* →
// *Review*; #2028): whether the caller may review (`training.outlines.review`, through the feature check, so a coach
// never sees a link to a page that refuses them), submitting an outline, and approving or returning one with the
// `updatedAt` the reviewer read. Authorization stays on the routes and commands.
import { useQuery } from '@tanstack/react-query'
import { apiCall, apiCallOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import type { OutlineReviewStatus, ReviewDecision } from '../../lib/review'

export const REVIEW_HREF = '/club/training/review'

const REVIEW_FEATURE = 'training.outlines.review'

function grants(granted: readonly string[], feature: string): boolean {
  return granted.some(
    (entry) => entry === '*' || entry === feature || (entry.endsWith('.*') && feature.startsWith(entry.slice(0, -1))),
  )
}

/** Whether the signed-in user may review outlines; false while the check runs or when it fails. */
export function useCanReview(): boolean {
  const query = useQuery({
    queryKey: ['feature-check', REVIEW_FEATURE],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const call = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ features: [REVIEW_FEATURE] }),
      })
      return call.ok && Array.isArray(call.result?.granted) ? call.result.granted.map(String) : []
    },
  })
  return grants(query.data ?? [], REVIEW_FEATURE)
}

export type ReviewResult = { id: string; updatedAt: string; reviewStatus: OutlineReviewStatus }

export async function submitOutline(id: string, errorMessage: string): Promise<ReviewResult> {
  const call = await apiCallOrThrow<ReviewResult>(
    `/api/training/outlines/${encodeURIComponent(id)}/submit`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) },
    { errorMessage },
  )
  if (!call.result) throw new Error(errorMessage)
  return call.result
}

export async function reviewOutline(
  id: string,
  input: { decision: ReviewDecision; note: string; updatedAt: string },
  errorMessage: string,
): Promise<ReviewResult> {
  const call = await apiCallOrThrow<ReviewResult>(
    `/api/training/outlines/${encodeURIComponent(id)}/review`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ decision: input.decision, note: input.note.trim() || null, updatedAt: input.updatedAt }),
    },
    { errorMessage },
  )
  if (!call.result) throw new Error(errorMessage)
  return call.result
}
