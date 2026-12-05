// `GET /api/duties/my` (volunteer duty spec M-D2, M-D3, REQ-VD10; phase 2, #1127): the caller's own duties that have not
// ended and the open slots of the next 30 days they may take and have not taken, each listed once; `summary=today`
// answers the Today tile: the next duty and how many slots look for volunteers.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { MY_PAGE_SIZE_DEFAULT, MY_PAGE_SIZE_MAX } from '../../lib/my-duties'
import { readMyDuties, readMyDutiesSummary } from '../../services/my'
import { NO_STORE, UNAUTHORIZED, callerContext, dutiesOn, errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['duties.use'] },
}

const querySchema = z.object({
  summary: z.enum(['today']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MY_PAGE_SIZE_MAX).default(MY_PAGE_SIZE_DEFAULT),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const caller = await callerContext(request)
    if (!caller) return UNAUTHORIZED()
    const on = await dutiesOn(caller)
    const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!parsed.success) {
      return Response.json({ error: 'Invalid query', details: parsed.error.issues }, { status: 400 })
    }
    const { container } = caller.ctx
    const body =
      parsed.data.summary === 'today'
        ? await readMyDutiesSummary(container, caller.scope, caller.grants, caller.personId, on)
        : await readMyDuties(container, caller.scope, caller.grants, caller.personId, on, {
            page: parsed.data.page,
            pageSize: parsed.data.pageSize,
          })
    return Response.json(body, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'duties.my')
  }
}

const myDutySchema = z.object({
  signupId: z.uuid(),
  slotId: z.uuid(),
  occurrenceId: z.uuid(),
  name: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  status: z.string(),
  activityName: z.string().nullable(),
  placeLabel: z.string().nullable(),
  afterCutoff: z.boolean(),
  expiresAt: z.string().nullable().describe('When an assignment waiting for the answer lapses (phase 4)'),
  updatedAt: z.string(),
})

const openDutySchema = z.object({
  slotId: z.uuid(),
  occurrenceId: z.uuid(),
  name: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  capacity: z.number().int(),
  free: z.number().int(),
  audience: z.enum(['group', 'section', 'event']),
  notes: z.string().nullable(),
  activityName: z.string().nullable(),
  placeLabel: z.string().nullable(),
})

const viewSchema = z.union([
  z.object({
    cutoffHours: z.number().int(),
    mine: z.array(myDutySchema),
    open: z.object({
      items: z.array(openDutySchema),
      total: z.number().int(),
      page: z.number().int(),
      pageSize: z.number().int(),
      totalPages: z.number().int(),
    }),
  }),
  z.object({ next: myDutySchema.nullable(), openCount: z.number().int() }).describe('`summary=today`'),
])

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'My duties',
  methods: {
    GET: {
      summary:
        'The caller’s duties and the open slots of the next 30 days they may take (`summary=today`: the Today tile).',
      query: querySchema,
      responses: [{ status: 200, description: 'The caller’s duties', schema: viewSchema }],
      errors: [
        { status: 400, description: 'Invalid query', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `duties.use`', schema: errorSchema },
        { status: 404, description: '`duties_disabled`', schema: errorSchema },
      ],
    },
  },
}
