// `/api/facilities/rental-series` (season rentals spec REQ-SR02, REQ-SR03, the series rows of *API, Command, and Error
// Contracts*; #1243): `GET` lists the organization's season series for staff with `facilities.rentals.manage` — newest
// first, by derived status (DD-SR10, filtered in SQL through the series' dates) and place: every place for the club
// administrator, the places of their grant for the facility attendant (#1313), 403 `scope_denied` for a caller with
// neither grant; no free-text search, because the renter's name is encrypted. `POST` runs
// `facilities.rental_series.create` and answers 201 with the series id and the ids of the rentals it created.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import type { RentalSeriesCommandResult } from '../../commands/rental-series'
import { rentalSeriesCreateSchema, rentalSeriesListQuerySchema } from '../../data/validators'
import { seriesPlaceIds } from '../../lib/place-scope'
import { listSeries } from '../../services/rental-series'
import { errorSchema, rentalSeriesItemSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['facilities.rentals.manage'] },
  POST: { requireAuth: true, requireFeatures: ['facilities.rentals.manage'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const query = rentalSeriesListQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const placeIds = seriesPlaceIds(await scopeContract.resolve(ctx))
    if (placeIds === 'denied') return Response.json({ error: 'Forbidden', code: 'scope_denied' }, { status: 403 })
    const list = await listSeries(ctx.container, scope, query, new Date(), placeIds)
    return Response.json(list, { headers: { 'cache-control': 'no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'facilities.rental_series.list')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, RentalSeriesCommandResult>('facilities.rental_series.create', {
      input: typeof body === 'object' && body !== null ? body : {},
      ctx,
    })
    return Response.json({ id: result.entity.id, rentalIds: result.rentals.map((row) => row.id) }, { status: 201 })
  } catch (error: unknown) {
    return errorResponse(error, 'facilities.rental_series.create')
  }
}

const listResponseSchema = z.object({
  items: z.array(rentalSeriesItemSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  totalPages: z.number().int(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Facilities',
  summary: 'Season rentals',
  methods: {
    GET: {
      summary: 'List season rentals',
      description:
        'The organization\'s season rental series (the facility attendant: those of their places), newest first, each with its pattern, renter, derived status (`active` while a date ahead holds its slot, `cancelled` after "cancel from date" left nothing, else `ended`) and the dates left. Filters: `status`, `placeId`.',
      query: rentalSeriesListQuerySchema,
      responses: [{ status: 200, description: 'A page of series', schema: listResponseSchema }],
      errors: [
        { status: 400, description: 'Invalid query', schema: errorSchema },
        {
          status: 403,
          description: 'Missing `facilities.rentals.manage`, or neither the club-wide nor a facility attendant grant',
          schema: errorSchema,
        },
      ],
    },
    POST: {
      summary: 'Enter a season rental',
      description:
        "Saves a renter's weekly season as one series and one `requested` rental per free date, in one transaction under the occupancy lock: each date is quoted with the rate valid on it, gets its own payment and free-cancellation deadlines and, with `payments`, its own charge. `skipDates` lists the dates that cannot be booked and staff accepted to skip; they become exception dates. Any other date with an issue refuses the whole save. The renter gets one confirmation e-mail with every date's cancellation link.",
      requestBody: { contentType: 'application/json', schema: rentalSeriesCreateSchema },
      responses: [
        {
          status: 201,
          description: 'The series and its rentals',
          schema: z.object({ id: z.uuid(), rentalIds: z.array(z.uuid()) }),
        },
      ],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        {
          status: 409,
          description: '`rental_series_conflict` with `dates` (each date and its issue codes) not skipped',
          schema: errorSchema,
        },
        {
          status: 422,
          description:
            '`facilities_reference_invalid`, `rental_renter_invalid`, `rental_series_pattern_invalid`, `rental_series_too_long`, `rental_series_empty`',
          schema: errorSchema,
        },
      ],
    },
  },
}
