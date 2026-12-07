// `GET /api/facilities/rental-series/{id}` (season rentals spec REQ-SR03, REQ-SR04; #1243): one season series for
// staff with `facilities.rentals.manage` — its pattern, renter and contact, the derived status, every date with its
// status, amount and charge state, the total and the amount still open; for the club administrator only (403
// `scope_denied` otherwise). Another club's id answers 404.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { managesSeries } from '../../../lib/place-scope'
import { seriesDetail } from '../../../services/rental-series'
import { errorSchema, rentalSeriesDetailSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['facilities.rentals.manage'] },
}

const paramsSchema = z.object({ id: z.uuid() })

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const parsed = paramsSchema.safeParse(await context.params)
    if (!parsed.success) return Response.json({ error: 'Not found' }, { status: 404 })
    if (!managesSeries(await scopeContract.resolve(ctx))) {
      return Response.json({ error: 'Forbidden', code: 'scope_denied' }, { status: 403 })
    }
    const detail = await seriesDetail(ctx, scope, parsed.data.id, new Date())
    if (!detail) return Response.json({ error: 'Not found' }, { status: 404 })
    return Response.json(detail, { headers: { 'cache-control': 'no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'facilities.rental_series.read')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Facilities',
  summary: 'Season rental',
  methods: {
    GET: {
      summary: 'Read a season rental',
      description:
        'One season series with its pattern, renter, contact, derived status, every date (status, amount, charge state) and the totals (owed and still open).',
      responses: [{ status: 200, description: 'The series', schema: rentalSeriesDetailSchema }],
      errors: [
        { status: 403, description: 'Missing `facilities.rentals.manage`', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
      ],
    },
  },
}
