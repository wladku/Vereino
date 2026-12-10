// `GET /api/facilities/rental-series/{id}` (season rentals spec REQ-SR03, REQ-SR04; #1243): one season series for
// staff with `facilities.rentals.manage` — its pattern, renter and contact, the derived status, every date with its
// status, amount and charge state, the total and the amount still open. The club administrator reads every series
// with its billing details; the facility attendant reads the series of their places without billing details (#1313,
// REQ-SR06); a series of another place, or a caller with neither grant, answers 403 `scope_denied`. Another club's id
// answers 404.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { billingDetailsAllowed, seriesPlaceIds } from '../../../lib/place-scope'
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
    const grants = await scopeContract.resolve(ctx)
    const placeIds = seriesPlaceIds(grants)
    if (placeIds === 'denied') return Response.json({ error: 'Forbidden', code: 'scope_denied' }, { status: 403 })
    const detail = await seriesDetail(ctx, scope, parsed.data.id, new Date(), {
      placeIds,
      withBilling: billingDetailsAllowed(grants, true),
    })
    if (!detail) return Response.json({ error: 'Not found' }, { status: 404 })
    if (detail === 'out_of_scope') {
      return Response.json({ error: 'Forbidden', code: 'scope_denied' }, { status: 403 })
    }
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
        'One season series with its pattern, renter, contact, derived status, every date (status, amount, charge state) and the totals (owed and still open). The billing details are empty for the facility attendant, who reads the series of their places only.',
      responses: [{ status: 200, description: 'The series', schema: rentalSeriesDetailSchema }],
      errors: [
        {
          status: 403,
          description: "Missing `facilities.rentals.manage`, or a series outside the caller's places",
          schema: errorSchema,
        },
        { status: 404, description: 'Not found', schema: errorSchema },
      ],
    },
  },
}
