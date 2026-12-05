// `POST /api/open_events/public/{clubSlug}/entries/confirm` → `open_events.entries.confirm` (open tournaments spec
// P-OE3, DD-OE07, DD-OE08, REQ-OE05; #1112): the confirmation page posts the e-mailed token in the body — never in a
// path, so access logs never carry it, and the page's GET spends nothing. The link is looked up within the slug's club
// only; another club's token, an unknown, used or expired one answers 410 without data, and so does a confirmation after
// the deadline (`signup_closed_confirm`, the entry is deleted). The entry goes to `new`, or onto the waiting list of a
// full category (with its number).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { enforceSessionlessLimits, tokenLimit } from '@/modules/foundation'
import type { ConfirmResult } from '../../../../../commands/entries'
import { entryTokenSchema } from '../../../../../data/validators'
import { errorSchema, publicRoute, routeParam, sessionlessContext, type RouteContext } from '../../../../shared'

export const metadata = {
  POST: { requireAuth: false, rateLimit: { points: 30, duration: 600, keyPrefix: 'open_events_public_confirm' } },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return publicRoute('open_events.public.confirm', async () => {
    const body: unknown = await request.json().catch(() => null)
    const parsed = entryTokenSchema.safeParse(body)
    if (!parsed.success) return Response.json({ error: 'Validation failed' }, { status: 400 })
    const limited = await enforceSessionlessLimits(request, [
      tokenLimit('open_events_confirm_token_write', parsed.data.token, 'write'),
    ])
    if (limited) return limited
    const ctx = await sessionlessContext(request)
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, ConfirmResult>('open_events.entries.confirm', {
        input: { ...parsed.data, clubSlug: await routeParam(context, 'clubSlug') },
        ctx,
      })
    return Response.json({ state: result.entity.state, waitingNumber: result.waitingNumber })
  })
}

const confirmedSchema = z.object({
  state: z.enum(['new', 'waiting']),
  waitingNumber: z.number().int().nullable().describe('The place on the waiting list of a full category'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Confirm an entry',
  methods: {
    POST: {
      summary: 'Confirm an entry with the e-mailed token',
      description:
        'Sessionless (REQ-OE05). Spends the 1-hour link; the token goes in the body. Rate-limited per IP and per token.',
      requestBody: { contentType: 'application/json', schema: entryTokenSchema },
      responses: [{ status: 200, description: 'The entry reached the organiser', schema: confirmedSchema }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        {
          status: 410,
          description: '`token_link_expired`, `token_link_used`, `signup_closed_confirm`; no data',
          schema: errorSchema,
        },
        { status: 429, description: 'Too many requests', schema: errorSchema },
      ],
    },
  },
}
