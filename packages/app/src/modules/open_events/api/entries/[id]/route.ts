// `GET /api/open_events/entries/{id}` (open tournaments spec M-OE3, BR-OE5; #1112): one confirmed entry of a club event
// the caller organises, decrypted — the fields of BR-OE1/BR-OE2, the claim, the note, the reason, the waiting number,
// the times and the category's places. Anything else (unknown, another club's, unconfirmed, not organised) answers 404.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { entryDetail } from '../../../services/entry-views'
import { openEventsErrors } from '../../errors'
import { NO_STORE, entryCategorySummarySchema, errorSchema, memberContext } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
}

type Context = { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context): Promise<Response> {
  try {
    const params = z.object({ id: z.uuid() }).safeParse(await context.params)
    if (!params.success) return await openEventsErrors.throw('entry_not_found')
    const member = await memberContext(request)
    if (!member.ok) return member.error
    const detail = await entryDetail(
      { container: member.ctx.container, scope: member.scope, grants: member.grants },
      params.data.id,
    )
    if (!detail) return await openEventsErrors.throw('entry_not_found')
    return Response.json(detail, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.entries.detail')
  }
}

const detailSchema = z.object({
  id: z.uuid(),
  clubEventId: z.uuid(),
  eventName: z.string(),
  category: entryCategorySummarySchema,
  kind: z.enum(['team', 'individual']),
  state: z.string(),
  tab: z.string().nullable(),
  source: z.enum(['form', 'organiser']),
  teamName: z.string().nullable(),
  clubName: z.string().nullable(),
  playersCount: z.number().int().nullable(),
  childFirstName: z.string().nullable(),
  childLastName: z.string().nullable(),
  birthYear: z.number().int().nullable(),
  childClubName: z.string().nullable(),
  contactFirstName: z.string(),
  contactLastName: z.string(),
  contactEmail: z.string(),
  contactPhone: z.string(),
  feeTierClaim: z.enum(['standard', 'member', 'partner']),
  fee: z.object({
    tier: z.enum(['standard', 'member', 'partner']).nullable(),
    amount: z.number().int().nullable(),
    currency: z.string(),
    state: z.enum(['none', 'due', 'paid', 'cancelled']),
    paidAt: z.string().nullable(),
    paidAfterClose: z.boolean(),
    options: z.array(z.object({ tier: z.enum(['standard', 'member', 'partner']), amount: z.number().int() })),
    canRecord: z.boolean(),
    canCancel: z.boolean(),
  }),
  partnerClubName: z.string().nullable(),
  note: z.string().nullable(),
  decisionReason: z.string().nullable(),
  waitingNumber: z.number().int().nullable(),
  createdAt: z.string(),
  confirmedAt: z.string().nullable(),
  decidedAt: z.string().nullable(),
  closedAt: z.string().nullable(),
  updatedAt: z.string(),
  actingRole: z.string(),
  canDecide: z.boolean(),
  canWithdraw: z.boolean(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'One entry',
  methods: {
    GET: {
      summary: 'One entry of a club event the caller organises',
      responses: [{ status: 200, description: 'The entry', schema: detailSchema }],
      errors: [{ status: 404, description: '`entry_not_found`', schema: errorSchema }],
    },
  },
}
