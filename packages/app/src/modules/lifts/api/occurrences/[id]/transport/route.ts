// `GET /api/lifts/occurrences/{id}/transport` (parent lifts spec M-P5, REQ-LF14; #923): the session's transport for
// its staff — per direction the cars with their passengers, the present children without a lift and the open
// requests, and how many children are present and who has not answered yet (#974). No phone, pickup place, note or message. 404 while lifts are off, for an unknown session and for one the
// caller's grants do not cover (coach or assistant of its group or the session, coordinator of its section, the club
// administrator); 403 without `lifts.transport.view` (a guardian).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { liftsErrors } from '../../../errors'
import { assertLiftsOn } from '../../../../services/session'
import { readTransport } from '../../../../services/transport'
import { UNAUTHORIZED, errorSchema, isUuid, memberContext, routeParam, type RouteContext } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['lifts.transport.view'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const member = await memberContext(request)
    if (!member) return UNAUTHORIZED()
    await assertLiftsOn(member.ctx.container, member.scope)
    const id = await routeParam(context, 'id')
    if (!isUuid(id)) return await liftsErrors.throw('lifts_session_not_found')
    const view = await readTransport(member.ctx.container, member.scope, member.grants, id)
    return Response.json(view, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'lifts.occurrences.transport')
  }
}

const directionSchema = z.object({
  cars: z.array(
    z.object({
      offerId: z.uuid(),
      driverName: z.string(),
      driverKind: z.string(),
      seats: z.number().int(),
      freeSeats: z.number().int(),
      pickupTime: z.string(),
      passengers: z.array(z.object({ name: z.string(), needsConfirmation: z.boolean() })),
    }),
  ),
  withoutLift: z.array(z.string()).describe('Present children without a lift, as "Anna K."'),
  openRequests: z.array(
    z.object({ requestId: z.uuid(), requesterName: z.string(), passengers: z.array(z.string()), status: z.string() }),
  ),
})

const transportSchema = z.object({
  session: z.object({ id: z.uuid(), startAt: z.string(), closed: z.boolean(), cancelled: z.boolean() }),
  attendance: z
    .object({
      present: z.number().int().describe('Children who count as present'),
      unanswered: z
        .array(z.string())
        .describe('Children who have not answered a session that needs a confirmation, as "Anna K."'),
    })
    .describe('Who is present and who has not answered yet (#974)'),
  directions: z.object({ to: directionSchema, from: directionSchema }),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Lifts',
  summary: 'Session transport (staff)',
  methods: {
    GET: {
      summary:
        "The session's cars with their passengers, the present children without a lift and the open requests, per direction (no phones).",
      responses: [{ status: 200, description: 'The transport', schema: transportSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `lifts.transport.view`', schema: errorSchema },
        { status: 404, description: '`lifts_disabled`, `lifts_session_not_found`', schema: errorSchema },
      ],
    },
  },
}
