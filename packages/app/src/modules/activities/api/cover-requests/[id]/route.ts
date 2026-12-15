// `GET /api/activities/cover-requests/{id}` (coach substitutions spec *API* row; #1581): one request with its session,
// for the requester, a free candidate while it is open, the acceptor, a coordinator of the session's section or an
// administrator; anyone else — and a request of another club (D-034) — gets 404.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { readCoverRequest } from '../../../services/cover-requests'
import { coverRequestItemSchema, errorSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.coach'] },
}

const paramsSchema = z.object({ id: z.uuid() })

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    return Response.json(await readCoverRequest(ctx, scope, id), {
      headers: { 'cache-control': 'private, no-store' },
    })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.cover_requests.read')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'One cover request',
  methods: {
    GET: {
      summary: 'Read one cover request',
      description:
        'The request, its session and the caller’s role (`requester`, `acceptor`, `candidate`, `confirmer`). A colleague who is not a free candidate (or once the request is no longer open) gets 404.',
      responses: [{ status: 200, description: 'The request', schema: coverRequestItemSchema }],
      errors: [{ status: 404, description: 'Not found', schema: errorSchema }],
    },
  },
}
