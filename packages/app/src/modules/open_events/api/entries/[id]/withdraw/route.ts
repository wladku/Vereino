// `POST /api/open_events/entries/{id}/withdraw` → `open_events.entries.withdraw_for_entrant` (open tournaments spec M-OE3, REQ-OE07,
// BR-OE5; #1112): Withdraw an entry for the entrant — the entrant asked by phone; a freed place is announced to the organisers. Each decision e-mails the entrant. The body carries the entry's `updatedAt`
// (400 `lock_token_required` without it, 409 `optimistic_lock_conflict` when stale). An entry of an event the caller
// does not organise answers 404 like an unknown one (D-034).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import type { EntryCommandResult } from '../../../../commands/shared'
import { withdrawForEntrantSchema } from '../../../../data/validators'
import { openEventsErrors } from '../../../errors'
import { NO_STORE, decidedResponseSchema, errorSchema, memberContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
}

type Context = { params: Promise<{ id: string }> }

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
      .execute<unknown, EntryCommandResult & { waitingNumber?: number | null }>(
        'open_events.entries.withdraw_for_entrant',
        {
          input,
          ctx: member.ctx,
        },
      )
    return Response.json(
      {
        ok: true,
        id: result.entity.id,
        state: result.entity.state,
        updatedAt: result.entity.updatedAt.toISOString(),
        waitingNumber: result.waitingNumber ?? null,
      },
      { headers: NO_STORE },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.entries.withdraw_for_entrant')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Withdraw an entry for the entrant',
  methods: {
    POST: {
      summary: 'Withdraw an entry for the entrant',
      requestBody: { contentType: 'application/json', schema: withdrawForEntrantSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'Decided', schema: decidedResponseSchema }],
      errors: [
        { status: 400, description: '`lock_token_required`', schema: errorSchema },
        { status: 404, description: '`entry_not_found`', schema: errorSchema },
        { status: 409, description: '`entry_state_conflict`, `optimistic_lock_conflict`', schema: errorSchema },
      ],
    },
  },
}
