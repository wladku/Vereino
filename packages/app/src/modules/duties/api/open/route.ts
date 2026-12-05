// `GET /api/duties/open` (volunteer duty spec S-D2, REQ-VD13, Q-VD09; phase 3, #1128): the open slots of the coming days
// (`days`, at most 14) that still have free places or a volunteer asking for a swap, on the sessions the caller manages
// (coach of the group or the session, coordinator of the section, club administrator, or a coach or assistant on the
// group's roster that day or the assigned coach; #1174), earliest first. No names.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { OPEN_VIEW_DAYS_MAX } from '../../lib/rules'
import { readOpenSlots } from '../../services/open'
import { NO_STORE, UNAUTHORIZED, callerContext, dutiesOn, errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['duties.manage'] },
}

const querySchema = z.object({
  sectionId: z.uuid().optional(),
  days: z.coerce.number().int().min(1).max(OPEN_VIEW_DAYS_MAX).default(OPEN_VIEW_DAYS_MAX),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const caller = await callerContext(request)
    if (!caller) return UNAUTHORIZED()
    await dutiesOn(caller)
    const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!parsed.success) {
      return Response.json({ error: 'Invalid query', details: parsed.error.issues }, { status: 400 })
    }
    const body = await readOpenSlots(caller.ctx.container, caller.scope, caller.grants, caller.personId, {
      sectionId: parsed.data.sectionId ?? null,
      days: parsed.data.days,
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
    })
    return Response.json(body, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'duties.open')
  }
}

const itemSchema = z.object({
  slotId: z.uuid(),
  occurrenceId: z.uuid().describe('The session the slot shows on (for a slot on a club event, its first planned part)'),
  clubEventId: z.uuid().nullable().describe('Set for a slot on a club event as a whole (phase 5)'),
  sectionId: z.uuid().nullable().describe('Null for a slot on a whole-club event'),
  name: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  capacity: z.number().int(),
  free: z.number().int(),
  audience: z.enum(['group', 'section', 'event']),
  swapRequested: z.number().int(),
  assignmentsWaiting: z.number().int().describe('Assignments waiting for the answer (phase 4)'),
  activityName: z.string().nullable(),
  placeLabel: z.string().nullable(),
  sessionStartAt: z.string(),
  lastHelpRequestAt: z.string().nullable(),
  nextHelpRequestAt: z.string().nullable(),
  canCoordinate: z.boolean(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Unfilled duties',
  methods: {
    GET: {
      summary:
        'The open slots of the coming days with free places or a swap request, on the sessions the caller manages.',
      query: querySchema,
      responses: [
        {
          status: 200,
          description: 'One page of unfilled slots',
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
        { status: 403, description: 'Without `duties.manage`', schema: errorSchema },
        { status: 404, description: '`duties_disabled`', schema: errorSchema },
      ],
    },
  },
}
