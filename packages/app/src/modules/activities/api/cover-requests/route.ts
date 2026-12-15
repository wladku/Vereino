// `GET /api/activities/cover-requests` (coach substitutions spec *API* row, UI row "Today tile"; #1581): `for=me` — the
// caller's own active requests, the open requests offered to them (recomputed: a free coach candidate on the session
// date) and the ones they accepted; `for=confirm` — the accepted requests of the sections the caller coordinates (every
// one for an administrator), 403 without such a grant. Only requests that still hold a planned session, soonest first.
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { coverRequestListQuerySchema } from '../../data/validators'
import { listCoverRequests } from '../../services/cover-requests'
import { coverRequestPageSchema, errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.coach'] },
}

const noStore = { 'cache-control': 'private, no-store' }

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const query = coverRequestListQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    return Response.json(await listCoverRequests(ctx, scope, query), { headers: noStore })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.cover_requests.list')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Cover requests',
  methods: {
    GET: {
      summary: 'List the cover requests for the caller',
      description:
        '`for=me` (default): own open or accepted requests, open requests offered to the caller and requests the caller accepted. `for=confirm`: accepted requests the caller confirms as a coordinator of the session’s section or an administrator (403 without such a grant). `occurrenceId` narrows to one session.',
      query: coverRequestListQuerySchema,
      responses: [{ status: 200, description: 'A page of requests', schema: coverRequestPageSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        {
          status: 403,
          description: 'scope_denied (`for=confirm` without a coordinator or administrator grant)',
          schema: errorSchema,
        },
      ],
    },
  },
}
