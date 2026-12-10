// `GET|PUT /api/open_events/events/{clubEventId}` (open tournaments spec M-OE2, REQ-OE01, BR-OE5, BR-OE6, DD-OE12;
// #1111): the sign-up settings and categories of a club event the caller organises, with the club's defaults, the
// persons who may be named organisers and the club's partner club institutions; PUT → `open_events.events.save` with
// the whole category list and `updatedAt` (null for the first save). A club event of another club, an unknown one or
// one the caller does not organise answers 404 (D-034).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import type { OpenEventSaveResult } from '../../../commands/events'
import { openEventSaveSchema } from '../../../data/validators'
import { eventDetail } from '../../../services/views'
import { openEventsErrors } from '../../errors'
import { categorySchema, errorSchema, memberContext } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
  PUT: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
}

const paramsSchema = z.object({ clubEventId: z.uuid() })

type Context = { params: Promise<{ clubEventId: string }> }

async function detailResponse(request: Request, clubEventId: string): Promise<Response> {
  const member = await memberContext(request)
  if (!member.ok) return member.error
  const detail = await eventDetail(
    { container: member.ctx.container, scope: member.scope, grants: member.grants },
    clubEventId,
  )
  if (!detail) return openEventsErrors.throw('open_event_not_found')
  return Response.json(detail, { headers: { 'Cache-Control': 'no-store' } })
}

export async function GET(request: Request, context: Context): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return await openEventsErrors.throw('open_event_not_found')
    return await detailResponse(request, params.data.clubEventId)
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.events.detail')
  }
}

export async function PUT(request: Request, context: Context): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return await openEventsErrors.throw('open_event_not_found')
    const member = await memberContext(request)
    if (!member.ok) return member.error
    const body: unknown = await request.json().catch(() => ({}))
    const input = { ...(body && typeof body === 'object' ? body : {}), clubEventId: params.data.clubEventId }
    await member.ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, OpenEventSaveResult>('open_events.events.save', { input, ctx: member.ctx })
    return await detailResponse(request, params.data.clubEventId)
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.events.save')
  }
}

const partnerClubSchema = z.object({ id: z.uuid(), name: z.string(), institutionId: z.uuid().nullable() })

const detailSchema = z.object({
  clubEvent: z.object({
    id: z.uuid(),
    name: z.string(),
    publicSlug: z.string(),
    sectionId: z.uuid().nullable(),
    isPublic: z.boolean(),
    status: z.string(),
    startsAt: z.string().nullable(),
    endsAt: z.string().nullable(),
  }),
  openEvent: z
    .object({
      id: z.uuid(),
      signupEnabled: z.boolean(),
      signupClosesAt: z.string().nullable(),
      contactName: z.string().nullable(),
      contactEmail: z.string().nullable(),
      contactPhone: z.string().nullable(),
      rulesUrl: z.string().nullable(),
      informationText: z.string().nullable(),
      organizerPersonIds: z.array(z.uuid()),
      partnerClubs: z.array(partnerClubSchema),
      updatedAt: z.string(),
    })
    .nullable()
    .describe('Null before the first save'),
  categories: z.array(categorySchema),
  defaults: z.object({ currency: z.string(), timeZone: z.string(), contactPhone: z.string().nullable() }),
  signupUrl: z
    .string()
    .nullable()
    .describe(
      "The sign-up form's full address on the club's own address (#1403); null while the club has no page address",
    ),
  clubPageEnabled: z.boolean().describe('Whether the club page is on; the sign-up address works only then'),
  actingRole: z.string(),
  canNameOrganisers: z.boolean(),
  organiserOptions: z.array(z.object({ personId: z.uuid(), name: z.string() })),
  partnerClubOptions: z.array(z.object({ institutionId: z.uuid(), name: z.string() })),
})

const errors = [
  { status: 401, description: 'Unauthorized', schema: errorSchema },
  { status: 404, description: '`open_event_not_found`', schema: errorSchema },
]

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Sign-up settings of a club event',
  methods: {
    GET: {
      summary: 'The sign-up settings and categories of a club event the caller organises',
      responses: [{ status: 200, description: 'The set-up', schema: detailSchema }],
      errors,
    },
    PUT: {
      summary: 'Saves the sign-up settings and the whole category list (undoable)',
      requestBody: { contentType: 'application/json', schema: openEventSaveSchema.omit({ clubEventId: true }) },
      responses: [{ status: 200, description: 'The saved set-up', schema: detailSchema }],
      errors: [
        { status: 400, description: 'Invalid input, `lock_token_required`', schema: errorSchema },
        ...errors,
        { status: 409, description: '`event_cancelled`, `optimistic_lock_conflict`', schema: errorSchema },
        {
          status: 422,
          description:
            '`event_not_public`, `deadline_required`, `deadline_after_start`, `categories_required`, `category_years_invalid`, `category_member_fee_team`, `category_not_found`, `organiser_invalid`, `partner_club_invalid`',
          schema: errorSchema,
        },
      ],
    },
  },
}
