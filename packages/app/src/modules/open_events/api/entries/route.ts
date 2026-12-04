// `GET|POST /api/open_events/entries` (open tournaments spec M-OE3, B-OE1, REQ-OE07, REQ-OE09, BR-OE5; #1112):
// GET lists the confirmed entries of the club events the caller organises (one event with `clubEventId`, every
// organised event without it, B-OE1) by category, tab or state and a search over the decrypted names; with
// `clubEventId` it also sums each category's places (`categories`). POST → `open_events.entries.add`: an entry added by
// hand on the phone, accepted at once and without an e-mail (REQ-OE09). An event the caller does not organise, of
// another club or unknown answers 404 (D-034).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import type { EntryCommandResult } from '../../commands/shared'
import { entryAddSchema, entryListQuerySchema } from '../../data/validators'
import { listEntries } from '../../services/entry-views'
import { openEventsErrors } from '../errors'
import {
  NO_STORE,
  entryCategorySummarySchema,
  entryListItemSchema,
  errorSchema,
  fieldErrorResponse,
  memberContext,
} from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
  POST: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const member = await memberContext(request)
    if (!member.ok) return member.error
    const query = entryListQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!query.success) return Response.json({ error: 'Validation failed' }, { status: 400 })
    const list = await listEntries(
      { container: member.ctx.container, scope: member.scope, grants: member.grants },
      query.data,
    )
    if (!list) return await openEventsErrors.throw('open_event_not_found')
    return Response.json(list, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.entries.list')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const member = await memberContext(request)
    if (!member.ok) return member.error
    const body: unknown = await request.json().catch(() => null)
    const parsed = entryAddSchema.safeParse(body)
    if (!parsed.success) return fieldErrorResponse(parsed.error.issues)
    const { result } = await member.ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, EntryCommandResult>('open_events.entries.add', { input: body, ctx: member.ctx })
    return Response.json(
      { ok: true, id: result.entity.id, state: result.entity.state, updatedAt: result.entity.updatedAt.toISOString() },
      { status: 201, headers: NO_STORE },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.entries.add')
  }
}

const listSchema = z.object({
  items: z.array(entryListItemSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  totalPages: z.number().int(),
  categories: z.array(entryCategorySummarySchema).describe('With `clubEventId`: the places of each category'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Entries of open events',
  methods: {
    GET: {
      summary: 'The entries of the club events the caller organises',
      description:
        'Confirmed entries only. Filters: `clubEventId`, `categoryId`, `tab` (new, waiting, accepted, closed), `state`, `q`.',
      responses: [{ status: 200, description: 'The entries', schema: listSchema }],
      errors: [
        { status: 400, description: 'Invalid query', schema: errorSchema },
        { status: 404, description: '`open_event_not_found`', schema: errorSchema },
      ],
    },
    POST: {
      summary: 'Add an entry by hand',
      description: 'REQ-OE09: accepted at once, no e-mail; `agreedByPhone` must be true.',
      requestBody: { contentType: 'application/json', schema: entryAddSchema },
      responses: [
        {
          status: 201,
          description: 'The accepted entry',
          schema: z.object({ ok: z.literal(true), id: z.uuid(), state: z.string(), updatedAt: z.string() }),
        },
      ],
      errors: [
        { status: 404, description: '`open_event_not_found`', schema: errorSchema },
        {
          status: 409,
          description: '`event_cancelled`, `event_ended`, `entry_state_conflict` (duplicate)',
          schema: errorSchema,
        },
        {
          status: 422,
          description:
            '`entry_field_invalid`, `category_invalid`, `entry_kind_mismatch`, `birth_year_out_of_range`, `fee_tier_invalid`, `partner_club_invalid`, `event_entry_cap`',
          schema: errorSchema,
        },
      ],
    },
  },
}
