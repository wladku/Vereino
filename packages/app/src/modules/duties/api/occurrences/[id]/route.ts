// `GET /api/duties/occurrences/{id}` (volunteer duty spec REQ-VD03, REQ-VD06, M-D1, S-D1; #1126): the duty slots of a
// session as the caller sees them — staff of the session every slot with full names and the sign-up ids they act on;
// an eligible member the slots they may take, a minor participant the slots of their group read-only, with volunteers
// as "Anna K.". 404 while duties are off, for an unknown or other-club session and for a caller in no audience of it.
import { z } from 'zod'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { dutiesErrors } from '../../errors'
import { readOccurrenceDuties } from '../../../services/views'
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
    if (!isUuid(id)) return await dutiesErrors.throw('duties_session_not_found')
    const em = caller.ctx.container.resolve<EntityManager>('em').fork()
    const view = await readOccurrenceDuties(
      caller.ctx.container,
      em,
      caller.scope,
      id,
      on,
      caller.grants,
      caller.personId,
    )
    return Response.json(view, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'duties.occurrences.view')
  }
}

const volunteerSchema = z.object({
  name: z.string().describe('"Anna K." for members, the full name for staff of the session'),
  mine: z.boolean(),
  status: z.string(),
  signupId: z.uuid().optional().describe('Staff only'),
  updatedAt: z.string().optional().describe('Staff only'),
})

const slotSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  capacity: z.number().int(),
  taken: z.number().int(),
  free: z.number().int(),
  audience: z.enum(['group', 'section']),
  notes: z.string().nullable(),
  status: z.enum(['open', 'cancelled']),
  closed: z.boolean(),
  canSignUp: z.boolean(),
  volunteers: z.array(volunteerSchema),
  mySignup: z.object({ id: z.uuid(), status: z.string(), afterCutoff: z.boolean(), updatedAt: z.string() }).nullable(),
  updatedAt: z.string(),
})

const viewSchema = z.object({
  session: z.object({
    id: z.uuid(),
    startAt: z.string(),
    endAt: z.string(),
    status: z.string(),
    activityName: z.string().nullable(),
    placeLabel: z.string().nullable(),
  }),
  cutoffHours: z.number().int(),
  minor: z.boolean(),
  canManage: z.boolean(),
  canCoordinate: z.boolean(),
  slots: z.array(slotSchema),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Session duties',
  methods: {
    GET: {
      summary: 'The duty slots of a session as the caller sees them.',
      responses: [{ status: 200, description: 'The session duties', schema: viewSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `duties.use`', schema: errorSchema },
        { status: 404, description: '`duties_disabled`, `duties_session_not_found`', schema: errorSchema },
      ],
    },
  },
}
