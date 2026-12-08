// `POST /api/facilities/rental-series/quote` (season rentals spec REQ-SR01, J-SR01 step 3; #1243): every date of a
// season pattern with its result — the amount from the rate of that date and the deadlines when it is free, or the
// issues a save would refuse it with (the rental check's codes plus a start in the past), and the warning
// `pending_request` for an overlapping online request still on hold. Nothing is written and no lock is taken: the save
// judges again under the occupancy lock (DD-43, DD-SR09).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import {
  assertInScope,
  commandContextForRequest,
  errorResponse,
  scopeContract,
  trustedScopeOf,
} from '@/modules/foundation'
import { MANAGE_KINDS, placeTarget } from '../../../commands/shared'
import { rentalSeriesQuoteSchema } from '../../../data/validators'
import { clubRequestSettings, findPlaces } from '../../../services/directory'
import { evaluationTotals, quoteSeriesDates } from '../../../services/rental-series'
import { facilitiesErrors } from '../../errors'
import { errorSchema, seriesQuoteDateSchema } from '../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['facilities.rentals.manage'] },
}

const responseSchema = z.object({
  timeZone: z.string(),
  currency: z.string().describe('The club currency of the amounts (ISO 4217, #1310)'),
  dates: z.array(seriesQuoteDateSchema),
  totals: z.object({
    dates: z.number().int(),
    free: z.number().int(),
    amount: z.number().int().describe('Minor units: the sum of the free dates'),
  }),
})

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const input = rentalSeriesQuoteSchema.parse(await request.json().catch(() => ({})))
    const grants = await scopeContract.resolve(ctx)
    await assertInScope(grants, MANAGE_KINDS, placeTarget({ id: input.placeId, ...scope, placeId: input.placeId }))
    const places = await findPlaces(ctx.container, scope, [input.placeId])
    if (!places.has(input.placeId)) await facilitiesErrors.throw('facilities_reference_invalid', { field: 'placeId' })
    const evaluation = await quoteSeriesDates(ctx.container, scope, input, new Date())
    const { currency } = await clubRequestSettings(ctx.container, scope)
    return Response.json(
      {
        timeZone: evaluation.timeZone,
        currency,
        dates: evaluation.dates.map((date) => ({
          date: date.date,
          startsAt: date.startsAt.toISOString(),
          endsAt: date.endsAt.toISOString(),
          amount: date.amount,
          cancellationDeadline: date.cancellationDeadline.toISOString(),
          paymentDeadline: date.paymentDeadline.toISOString(),
          issues: date.issues,
          warnings: date.warnings,
        })),
        totals: evaluationTotals(evaluation.dates),
      },
      { headers: { 'cache-control': 'no-store' } },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'facilities.rental_series.quote')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Facilities',
  summary: 'Quote a season rental',
  methods: {
    POST: {
      summary: 'Check every date of a season rental without saving it',
      description:
        'Expands a weekly pattern (ISO `weekdays`, every `interval` weeks, `startsOn`–`endsOn`, at most 300 days and 150 dates, without `exdates`) at `startTime` in the club zone and judges each date as a staff entry would: the amount from the rate valid on that date and the deadlines, or the issues a save refuses (`rental_start_past`, `rental_units_invalid`, `rental_rate_missing`, `place_closed`, `maintenance_scheduled`, `zone_not_reservable`, `rental_conflict` with the conflicting entries, `entry_ban_active`). An online request on hold overlapping a free date adds the warning `pending_request`. Nothing is saved.',
      requestBody: { contentType: 'application/json', schema: rentalSeriesQuoteSchema },
      responses: [{ status: 200, description: 'Every date with its result', schema: responseSchema }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        {
          status: 422,
          description:
            '`facilities_reference_invalid` (unknown place), `rental_series_pattern_invalid`, `rental_series_too_long`, `rental_series_empty`',
          schema: errorSchema,
        },
      ],
    },
  },
}
