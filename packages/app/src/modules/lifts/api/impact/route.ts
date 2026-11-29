// `GET /api/lifts/impact` (parent lifts spec B-P1, REQ-LF01; #922): what switching lifts off would close — open offers
// and requests, agreed lifts of future sessions and the families they concern. Read by the club settings form before it
// asks for the confirmation. Counts only. Answers also while lifts are off (all zero then, nothing is open).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { liftsImpact } from '../../services/views'
import { UNAUTHORIZED, errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_core.manage'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return UNAUTHORIZED()
    return Response.json(await liftsImpact(ctx.container, scope))
  } catch (error: unknown) {
    return errorResponse(error, 'lifts.impact')
  }
}

const impactSchema = z.object({
  openOffers: z.number().int(),
  openRequests: z.number().int(),
  agreedFutureLifts: z.number().int(),
  families: z.number().int(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Lifts',
  summary: 'Lifts switch-off impact',
  methods: {
    GET: {
      summary: 'Counts of what switching parent lifts off would close (club administrator).',
      responses: [{ status: 200, description: 'The counts', schema: impactSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `club_core.manage`', schema: errorSchema },
      ],
    },
  },
}
