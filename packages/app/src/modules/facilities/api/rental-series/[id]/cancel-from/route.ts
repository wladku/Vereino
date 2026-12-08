// `POST /api/facilities/rental-series/{id}/cancel-from` — `facilities.rental_series.cancel_from` (season rentals spec
// REQ-SR03, J-SR02; #1243): cancels every date of the series that still holds its slot on or after `fromDate` (club
// zone), each free up to its stored free-cancellation deadline and late after it (its charge forfeited), and sends the
// renter one e-mail. Serialized on the occupancy lock: a second call finds nothing left (409).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { RentalSeriesCancelResult } from '../../../../commands/rental-series'
import { rentalSeriesCancelFromSchema } from '../../../../data/validators'
import { errorSchema } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['facilities.rentals.manage'] },
}

const paramsSchema = z.object({ id: z.uuid() })

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const parsed = paramsSchema.safeParse(await context.params)
    if (!parsed.success) return Response.json({ error: 'Not found' }, { status: 404 })
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, RentalSeriesCancelResult>(
      'facilities.rental_series.cancel_from',
      { input: { ...(typeof body === 'object' && body !== null ? body : {}), id: parsed.data.id }, ctx },
    )
    return Response.json({
      ok: true,
      id: result.entity.id,
      cancelled: result.cancelled,
      warnings: result.warnings,
      cancelledAt: result.entity.cancelledAt?.toISOString() ?? null,
    })
  } catch (error: unknown) {
    return errorResponse(error, 'facilities.rental_series.cancel_from')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Facilities',
  summary: 'Cancel a season rental from a date',
  methods: {
    POST: {
      summary: 'Cancel a season rental from a date',
      description:
        'Cancels every `requested` or `confirmed` date of the series starting on or after `fromDate` (club calendar date): `cancelled_free` up to its free-cancellation deadline, `cancelled_late` after it (the charge forfeited). A date whose charge is already paid is cancelled with the warning `charge_paid` (refunds belong to payments). The renter gets one e-mail listing the dates.',
      requestBody: { contentType: 'application/json', schema: rentalSeriesCancelFromSchema.omit({ id: true }) },
      responses: [
        {
          status: 200,
          description: 'The cancelled dates',
          schema: z.object({
            ok: z.literal(true),
            id: z.uuid(),
            cancelled: z.array(z.object({ rentalId: z.uuid(), status: z.enum(['cancelled_free', 'cancelled_late']) })),
            warnings: z.array(z.object({ rentalId: z.uuid(), code: z.literal('charge_paid') })),
            cancelledAt: z.string().nullable().describe('Set once no date ahead holds its slot'),
          }),
        },
      ],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        { status: 409, description: '`rental_series_nothing_to_cancel`', schema: errorSchema },
      ],
    },
  },
}
