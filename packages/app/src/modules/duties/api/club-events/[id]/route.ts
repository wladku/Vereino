// `GET /api/duties/club-events/{id}` (volunteer duty spec REQ-VD16, phase 5; #1130): the duty slots on a club event as
// a whole as the caller sees them — the event's coordinator and the staff of its parts with full names and the sign-up
// ids they act on, the people of every part's group with volunteers as "Anna K.". 404 while duties are off, for an
// unknown, removed or other-club event and for a caller who is neither staff of it nor in its audience.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { dutiesErrors } from '../../errors'
import { readClubEventDuties } from '../../../services/views'
import { clubEventRefSchema, slotSchema } from '../../view-schemas'
import {
  NO_STORE,
  UNAUTHORIZED,
  callerContext,
  dutiesOn,
  errorSchema,
  isUuid,
  routeParam,
  type RouteContext,
} from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['duties.use'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const caller = await callerContext(request)
    if (!caller) return UNAUTHORIZED()
    const on = await dutiesOn(caller)
    const id = await routeParam(context, 'id')
    if (!isUuid(id)) return await dutiesErrors.throw('duties_club_event_not_found')
    const view = await readClubEventDuties(caller.ctx.container, caller.scope, id, on, caller.grants, caller.personId)
    return Response.json(view, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'duties.club_events.view')
  }
}

const viewSchema = z.object({
  clubEvent: clubEventRefSchema.extend({ sectionId: z.uuid().nullable().describe('Null for a whole-club event') }),
  cutoffHours: z.number().int(),
  minor: z.boolean(),
  canManage: z.boolean(),
  canCoordinate: z.boolean(),
  slots: z.array(slotSchema),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Club event duties',
  methods: {
    GET: {
      summary: 'The duty slots on a club event as a whole as the caller sees them.',
      responses: [{ status: 200, description: 'The club event duties', schema: viewSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `duties.use`', schema: errorSchema },
        { status: 404, description: '`duties_disabled`, `duties_club_event_not_found`', schema: errorSchema },
      ],
    },
  },
}
