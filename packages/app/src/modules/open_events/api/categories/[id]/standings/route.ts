// `GET|PUT /api/open_events/categories/{id}/standings` (open tournaments spec M-OE6, REQ-OE15, BR-OE10, Q-OE09, BR-OE5;
// #1114): the final standings of a team category of a club event the caller organises — its accepted teams in the
// order of acceptance, each with its place, and whether they are published; PUT → `open_events.standings.save` with
// `{ places: [{ entryId, place }], published, updatedAt }` (places 1…n of accepted entries, ties allowed; `updatedAt`
// as read, null while the category has none). An individual category takes no standings (422 `standings_invalid`). A
// category of another club, an unknown one or one of an event the caller does not organise answers 404 (D-034).
// Undoable.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import type { StandingsResult } from '../../../../commands/day'
import { standingsSaveSchema } from '../../../../data/validators'
import { categoryStandings } from '../../../../services/day'
import { openEventsErrors } from '../../../errors'
import { NO_STORE, errorSchema, memberContext } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
  PUT: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
}

type Context = { params: Promise<{ id: string }> }

async function standingsResponse(request: Request, categoryId: string): Promise<Response> {
  const member = await memberContext(request)
  if (!member.ok) return member.error
  const standings = await categoryStandings(
    { container: member.ctx.container, scope: member.scope, grants: member.grants },
    categoryId,
  )
  if (!standings) return openEventsErrors.throw('open_event_not_found')
  return Response.json(standings, { headers: NO_STORE })
}

export async function GET(request: Request, context: Context): Promise<Response> {
  try {
    const params = z.object({ id: z.uuid() }).safeParse(await context.params)
    if (!params.success) return await openEventsErrors.throw('open_event_not_found')
    return await standingsResponse(request, params.data.id)
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.standings.detail')
  }
}

export async function PUT(request: Request, context: Context): Promise<Response> {
  try {
    const params = z.object({ id: z.uuid() }).safeParse(await context.params)
    if (!params.success) return await openEventsErrors.throw('open_event_not_found')
    const member = await memberContext(request)
    if (!member.ok) return member.error
    const body: unknown = await request.json().catch(() => ({}))
    const input = { ...(body && typeof body === 'object' ? body : {}), categoryId: params.data.id }
    await member.ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, StandingsResult>('open_events.standings.save', { input, ctx: member.ctx })
    return await standingsResponse(request, params.data.id)
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.standings.save')
  }
}

const standingsSchema = z.object({
  clubEventId: z.uuid(),
  eventName: z.string(),
  category: z.object({ id: z.uuid(), name: z.string(), kind: z.enum(['team', 'individual']) }),
  published: z.boolean(),
  publishedAt: z.string().nullable(),
  updatedAt: z.string().nullable().describe('The version to send back; null while the category has no standings'),
  teams: z.array(
    z.object({
      entryId: z.uuid(),
      teamName: z.string(),
      clubName: z.string().nullable(),
      place: z.number().int().nullable().describe('Null: not placed'),
    }),
  ),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Final standings of a category',
  methods: {
    GET: {
      summary: 'The standings of a team category of a club event the caller organises',
      responses: [{ status: 200, description: 'The standings', schema: standingsSchema }],
      errors: [{ status: 404, description: '`open_event_not_found`', schema: errorSchema }],
    },
    PUT: {
      summary: 'Save, publish or hide the standings of a team category',
      requestBody: { contentType: 'application/json', schema: standingsSaveSchema.omit({ categoryId: true }) },
      responses: [{ status: 200, description: 'The saved standings', schema: standingsSchema }],
      errors: [
        { status: 404, description: '`open_event_not_found`', schema: errorSchema },
        { status: 409, description: '`optimistic_lock_conflict`', schema: errorSchema },
        { status: 422, description: '`standings_invalid`', schema: errorSchema },
      ],
    },
  },
}
