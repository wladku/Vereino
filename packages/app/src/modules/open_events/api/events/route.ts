// `GET /api/open_events/events` (open tournaments spec M-OE1, BR-OE5; #1111): the club events the caller organises —
// all of them for an administrator, those of the own sections (and every whole-club event) for a coordinator, those a
// person is named organiser of — upcoming first, each with its sign-up summary (`openEvent`, null before the first
// set-up). List shape `{ items, total, page, pageSize, totalPages }`. A holder of the feature who organises nothing gets
// an empty list.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { listEvents } from '../../services/views'
import { errorSchema, memberContext } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
}

const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const member = await memberContext(request)
    if (!member.ok) return member.error
    const query = querySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const page = await listEvents(
      { container: member.ctx.container, scope: member.scope, grants: member.grants },
      query,
    )
    return Response.json(page, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.events.list')
  }
}

const itemSchema = z.object({
  clubEventId: z.uuid(),
  name: z.string(),
  sectionId: z.uuid().nullable(),
  isPublic: z.boolean(),
  status: z.string(),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  openEvent: z
    .object({
      id: z.uuid(),
      signupEnabled: z.boolean(),
      signupClosesAt: z.string().nullable(),
      categories: z.number().int(),
    })
    .nullable(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Club events the caller organises',
  methods: {
    GET: {
      summary: 'Lists the club events the caller organises with their sign-up summary',
      query: querySchema,
      responses: [
        {
          status: 200,
          description: 'One page',
          schema: z.object({
            items: z.array(itemSchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
          }),
        },
      ],
      errors: [
        { status: 400, description: 'Invalid query', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
      ],
    },
  },
}
