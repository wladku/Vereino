// `POST /api/open_events/public/{clubSlug}/entries/status` (open tournaments spec P-OE4, DD-OE07, REQ-OE06; #1112): the
// entrant's status page posts the token from its path in the body; the link is looked up within the slug's club only.
// 200 with the state of that entry only — never another entry or a person of the club; 410 `token_link_expired` for an
// expired, unknown or foreign token (the page then offers a new link). Spends nothing.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { enforceSessionlessLimits, foundationErrors, tokenLimit } from '@/modules/foundation'
import { entryTokenSchema } from '../../../../../data/validators'
import { entryStatus } from '../../../../../services/entry-views'
import { errorSchema, publicRoute, routeParam, type RouteContext } from '../../../../shared'

export const metadata = {
  POST: { requireAuth: false, rateLimit: { points: 60, duration: 60, keyPrefix: 'open_events_public_status' } },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return publicRoute('open_events.public.status', async () => {
    const body: unknown = await request.json().catch(() => null)
    const parsed = entryTokenSchema.safeParse(body)
    if (!parsed.success) return Response.json({ error: 'Validation failed' }, { status: 400 })
    const limited = await enforceSessionlessLimits(request, [
      tokenLimit('open_events_status_token_read', parsed.data.token, 'read'),
    ])
    if (limited) return limited
    const container = await createRequestContainer()
    const result = await entryStatus(container, await routeParam(context, 'clubSlug'), parsed.data.token)
    if (result.status !== 'ok') {
      const error = await foundationErrors.create(
        'token_link_expired',
        'club' in result ? { club: result.club } : undefined,
      )
      return Response.json(error.body, { status: error.status })
    }
    return Response.json(result.value)
  })
}

const statusSchema = z.object({
  club: z.object({ name: z.string(), slug: z.string() }),
  eventName: z.string(),
  eventSlug: z.string().nullable(),
  categoryName: z.string(),
  kind: z.enum(['team', 'individual']),
  state: z.enum(['new', 'waiting', 'accepted', 'rejected', 'withdrawn', 'cancelled']),
  teamName: z.string().nullable(),
  waitingNumber: z.number().int().nullable(),
  decisionReason: z.string().nullable().describe('The reject reason (rejected only)'),
  confirmedAt: z.string().nullable(),
  decidedAt: z.string().nullable(),
  closedAt: z.string().nullable(),
  canWithdraw: z.boolean(),
  fee: z
    .object({
      amount: z.number().int(),
      currency: z.string(),
      tier: z.enum(['standard', 'member', 'partner']).nullable(),
      state: z.enum(['none', 'due', 'paid', 'cancelled']),
    })
    .nullable()
    .describe('The fee fixed at acceptance and whether it was paid (#1113); nothing is paid online'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Entry status',
  methods: {
    POST: {
      summary: 'The state of an entry through its status link',
      description: 'Sessionless (REQ-OE06). The token goes in the body. Read only.',
      requestBody: { contentType: 'application/json', schema: entryTokenSchema },
      responses: [{ status: 200, description: 'The entry', schema: statusSchema }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 410, description: '`token_link_expired` (expired, unknown or of another club)', schema: errorSchema },
        { status: 429, description: 'Too many requests', schema: errorSchema },
      ],
    },
  },
}
