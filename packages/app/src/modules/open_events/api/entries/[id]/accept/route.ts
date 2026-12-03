// `POST /api/open_events/entries/{id}/accept` → `open_events.entries.accept` (open tournaments spec M-OE3, REQ-OE07,
// BR-OE5; #1112): Accept an entry — BR-OE4, DD-OE08: the category is locked and counted again; 409 `category_full` unless `overLimit` (the organiser confirmed accepting beyond the places). Each decision e-mails the entrant. The body carries the entry's `updatedAt`
// (400 `lock_token_required` without it, 409 `optimistic_lock_conflict` when stale). An entry of an event the caller
// does not organise answers 404 like an unknown one (D-034).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import type { EntryCommandResult } from '../../../../commands/shared'
import { acceptEntrySchema } from '../../../../data/validators'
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
      .execute<unknown, EntryCommandResult & { waitingNumber?: number | null }>('open_events.entries.accept', {
        input,
        ctx: member.ctx,
      })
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
    return errorResponse(error, 'open_events.entries.accept')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Accept an entry',
  methods: {
    POST: {
      summary: 'Accept an entry',
      requestBody: { contentType: 'application/json', schema: acceptEntrySchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'Decided', schema: decidedResponseSchema }],
      errors: [
        { status: 400, description: '`lock_token_required`', schema: errorSchema },
        { status: 404, description: '`entry_not_found`', schema: errorSchema },
        {
          status: 409,
          description: '`entry_state_conflict`, `category_full`, `event_cancelled`, `optimistic_lock_conflict`',
          schema: errorSchema,
        },
      ],
    },
  },
}
