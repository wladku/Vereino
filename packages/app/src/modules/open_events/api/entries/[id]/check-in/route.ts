// `PUT /api/open_events/entries/{id}/check-in` → `open_events.entries.check_in` (open tournaments spec M-OE4, REQ-OE13,
// BR-OE5; #1114): on the day the organiser marks an accepted entry arrived, with the players a team brought, or clears
// it. Allowed from the day before the event until the day after it ends (club time zone): 409 `check_in_closed`
// otherwise. The body carries the entry's `updatedAt` (400 `lock_token_required` without it, 409
// `optimistic_lock_conflict` when stale). An entry of an event the caller does not organise answers 404 like an unknown
// one (D-034). Undoable.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import type { EntryCommandResult } from '../../../../commands/shared'
import { checkInSchema } from '../../../../data/validators'
import { openEventsErrors } from '../../../errors'
import { NO_STORE, errorSchema, memberContext } from '../../../shared'

export const metadata = {
  PUT: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
}

type Context = { params: Promise<{ id: string }> }

const checkedInSchema = z.object({
  ok: z.literal(true),
  id: z.uuid(),
  checkedInAt: z.string().nullable(),
  checkedInPlayers: z.number().int().nullable(),
  updatedAt: z.string(),
})

export async function PUT(request: Request, context: Context): Promise<Response> {
  try {
    const params = z.object({ id: z.uuid() }).safeParse(await context.params)
    if (!params.success) return await openEventsErrors.throw('entry_not_found')
    const member = await memberContext(request)
    if (!member.ok) return member.error
    const body: unknown = await request.json().catch(() => ({}))
    const input = { ...(body && typeof body === 'object' ? body : {}), id: params.data.id }
    const { result } = await member.ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, EntryCommandResult>('open_events.entries.check_in', { input, ctx: member.ctx })
    return Response.json(
      {
        ok: true,
        id: result.entity.id,
        checkedInAt: result.entity.checkedInAt?.toISOString() ?? null,
        checkedInPlayers: result.entity.checkedInPlayers ?? null,
        updatedAt: result.entity.updatedAt.toISOString(),
      },
      { headers: NO_STORE },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.entries.check_in')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Check in an entry',
  methods: {
    PUT: {
      summary: 'Mark an accepted entry arrived (with the players of a team) or not arrived',
      requestBody: { contentType: 'application/json', schema: checkInSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'Saved', schema: checkedInSchema }],
      errors: [
        { status: 400, description: '`lock_token_required`', schema: errorSchema },
        { status: 404, description: '`entry_not_found`', schema: errorSchema },
        {
          status: 409,
          description: '`check_in_closed`, `entry_state_conflict`, `optimistic_lock_conflict`',
          schema: errorSchema,
        },
      ],
    },
  },
}
