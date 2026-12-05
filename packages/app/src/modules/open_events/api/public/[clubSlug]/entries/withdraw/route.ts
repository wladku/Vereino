// `POST /api/open_events/public/{clubSlug}/entries/withdraw` → `open_events.entries.withdraw` (open tournaments spec
// P-OE4, BR-OE8, REQ-OE06; #1112): the entrant withdraws with the status link's token in the body, until the event
// starts. 409 `entry_state_conflict` for a closed entry, `event_started` after the start; 410 for an unknown, expired or
// foreign token.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { enforceSessionlessLimits, tokenLimit } from '@/modules/foundation'
import { entryTokenSchema } from '../../../../../data/validators'
import { errorSchema, publicRoute, routeParam, sessionlessContext, type RouteContext } from '../../../../shared'

export const metadata = {
  POST: { requireAuth: false, rateLimit: { points: 30, duration: 600, keyPrefix: 'open_events_public_withdraw' } },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return publicRoute('open_events.public.withdraw', async () => {
    const body: unknown = await request.json().catch(() => null)
    const parsed = entryTokenSchema.safeParse(body)
    if (!parsed.success) return Response.json({ error: 'Validation failed' }, { status: 400 })
    const limited = await enforceSessionlessLimits(request, [
      tokenLimit('open_events_withdraw_token_write', parsed.data.token, 'write'),
    ])
    if (limited) return limited
    const ctx = await sessionlessContext(request)
    await ctx.container.resolve<CommandBus>('commandBus').execute('open_events.entries.withdraw', {
      input: { ...parsed.data, clubSlug: await routeParam(context, 'clubSlug') },
      ctx,
    })
    return Response.json({ ok: true, state: 'withdrawn' })
  })
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Withdraw an entry',
  methods: {
    POST: {
      summary: 'Withdraw an entry through its status link',
      description: 'Sessionless (REQ-OE06, BR-OE8). The token goes in the body. Until the event starts.',
      requestBody: { contentType: 'application/json', schema: entryTokenSchema },
      responses: [
        {
          status: 200,
          description: 'Withdrawn',
          schema: z.object({ ok: z.literal(true), state: z.literal('withdrawn') }),
        },
      ],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 409, description: '`entry_state_conflict`, `event_started`', schema: errorSchema },
        { status: 410, description: '`token_link_expired`', schema: errorSchema },
        { status: 429, description: 'Too many requests', schema: errorSchema },
      ],
    },
  },
}
