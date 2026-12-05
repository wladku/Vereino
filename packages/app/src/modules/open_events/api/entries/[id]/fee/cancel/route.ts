// `POST /api/open_events/entries/{id}/fee/cancel` → `open_events.entries.cancel_fee` (open tournaments spec M-OE3,
// BR-OE8, DD-OE09, BR-OE5; #1113): an entry withdrawn after the sign-up deadline keeps its charge open; the organiser
// cancels it here by the club's own rule. 409 `fee_not_due` for any other entry or when money was recorded on the
// charge. The body carries the entry's `updatedAt` (400 `lock_token_required` without it, 409
// `optimistic_lock_conflict` when stale). An entry of an event the caller does not organise answers 404 (D-034).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import type { EntryCommandResult } from '../../../../../commands/shared'
import { cancelFeeSchema } from '../../../../../data/validators'
import { openEventsErrors } from '../../../../errors'
import { NO_STORE, errorSchema, memberContext } from '../../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
}

type Context = { params: Promise<{ id: string }> }

const cancelledSchema = z.object({
  ok: z.literal(true),
  id: z.uuid(),
  state: z.string(),
  feeState: z.string(),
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
      .execute<unknown, EntryCommandResult>('open_events.entries.cancel_fee', { input, ctx: member.ctx })
    return Response.json(
      {
        ok: true,
        id: result.entity.id,
        state: result.entity.state,
        feeState: result.entity.feeState,
        updatedAt: result.entity.updatedAt.toISOString(),
      },
      { headers: NO_STORE },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.entries.cancel_fee')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Cancel an entry fee',
  methods: {
    POST: {
      summary: 'Cancel the fee of an entry withdrawn after the deadline',
      requestBody: { contentType: 'application/json', schema: cancelFeeSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'Cancelled', schema: cancelledSchema }],
      errors: [
        { status: 400, description: '`lock_token_required`', schema: errorSchema },
        { status: 404, description: '`entry_not_found`', schema: errorSchema },
        { status: 409, description: '`fee_not_due`, `optimistic_lock_conflict`', schema: errorSchema },
      ],
    },
  },
}
