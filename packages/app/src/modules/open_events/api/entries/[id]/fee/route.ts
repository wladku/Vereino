// `POST /api/open_events/entries/{id}/fee` → `open_events.entries.record_fee` (open tournaments spec M-OE3, REQ-OE11,
// DD-OE09, BR-OE5; #1113): "Paid in cash" / "Paid by transfer" — the entry's due fee is recorded as one payment on its
// `payments` charge (`recordSourcePayment`); cash is held by the organiser until their next cash handover (D-042).
// Nothing is collected online. The body carries the entry's `updatedAt` (400 `lock_token_required` without it, 409
// `optimistic_lock_conflict` when stale). An entry of an event the caller does not organise answers 404 like an unknown
// one (D-034).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import type { RecordFeeResult } from '../../../../commands/entries'
import { recordFeeSchema } from '../../../../data/validators'
import { openEventsErrors } from '../../../errors'
import { NO_STORE, errorSchema, memberContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
}

type Context = { params: Promise<{ id: string }> }

const recordedSchema = z.object({
  ok: z.literal(true),
  id: z.uuid(),
  state: z.string(),
  feeState: z.string(),
  paymentId: z.uuid(),
  amount: z.number().int(),
  updatedAt: z.string(),
})

export async function POST(request: Request, context: Context): Promise<Response> {
  try {
    const params = z.object({ id: z.uuid() }).safeParse(await context.params)
    if (!params.success) return await openEventsErrors.throw('entry_not_found')
    const member = await memberContext(request)
    if (!member.ok) return member.error
    const body: unknown = await request.json().catch(() => ({}))
    const input = { ...(body && typeof body === 'object' ? body : {}), id: params.data.id }
    const { result } = await member.ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, RecordFeeResult>('open_events.entries.record_fee', { input, ctx: member.ctx })
    return Response.json(
      {
        ok: true,
        id: result.entity.id,
        state: result.entity.state,
        feeState: result.entity.feeState,
        paymentId: result.paymentId,
        amount: result.amount,
        updatedAt: result.entity.updatedAt.toISOString(),
      },
      { headers: NO_STORE },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.entries.record_fee')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Record an entry fee',
  methods: {
    POST: {
      summary: 'Record an entry fee paid in cash or by transfer',
      requestBody: { contentType: 'application/json', schema: recordFeeSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'Recorded', schema: recordedSchema }],
      errors: [
        { status: 400, description: '`lock_token_required`', schema: errorSchema },
        { status: 404, description: '`entry_not_found`', schema: errorSchema },
        {
          status: 409,
          description: '`fee_not_due`, `charge_not_payable`, `charge_already_paid`, `optimistic_lock_conflict`',
          schema: errorSchema,
        },
        { status: 422, description: '`payment_date_in_future`', schema: errorSchema },
      ],
    },
  },
}
