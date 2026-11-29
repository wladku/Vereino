// `GET /api/lifts/occurrences/{id}` (parent lifts spec M-P1, REQ-LF06, REQ-LF08, REQ-LF12; #922): the session's lifts
// as the caller sees them — free seats per direction, open offers, the requests they may see, the decisions waiting for
// them and their own agreed lifts with the counterpart's phone. 404 while lifts are off, for an unknown session and for
// a caller who is not eligible on it; an eligible caller without the consent gets the consent prompt and no data. The
// first sight of each counterpart's phone is written to the action log (ids only).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { liftsErrors } from '../../errors'
import { assertLiftsOn } from '../../../services/session'
import { readOccurrenceLifts } from '../../../services/views'
import {
  UNAUTHORIZED,
  errorSchema,
  isUuid,
  logPhoneReveals,
  memberContext,
  routeParam,
  type RouteContext,
} from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const member = await memberContext(request)
    if (!member) return UNAUTHORIZED()
    const timeZone = await assertLiftsOn(member.ctx.container, member.scope)
    const id = await routeParam(context, 'id')
    if (!isUuid(id)) return await liftsErrors.throw('lifts_session_not_found')
    const result = await readOccurrenceLifts(member.ctx.container, member.scope, id, timeZone, member.personId)
    await logPhoneReveals(member, result.revealed)
    const body: Partial<typeof result> = { ...result }
    delete body.revealed
    return Response.json(body, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'lifts.occurrences.view')
  }
}

const viewSchema = z
  .object({
    session: z.object({
      id: z.uuid(),
      startAt: z.string(),
      closed: z.boolean(),
      cancelled: z.boolean(),
      place: z.string().nullable(),
    }),
    role: z.object({ staff: z.boolean(), minor: z.boolean() }),
    consent: z.object({ granted: z.boolean() }),
    noticeAcknowledged: z.boolean(),
    noticeVersion: z.string(),
    directions: z.object({ to: z.object({ freeSeats: z.number() }), from: z.object({ freeSeats: z.number() }) }),
    offers: z.array(z.object({}).loose()),
    openRequests: z.array(z.object({}).loose()),
    decisions: z.array(z.object({}).loose()),
    myLifts: z.array(z.object({}).loose()).describe('Agreed lifts; `counterpartPhone` only for the two sides'),
    myWardsOnRoster: z.array(z.object({ personId: z.uuid(), name: z.string(), busy: z.array(z.string()) })),
  })
  .loose()

export const openApi: OpenApiRouteDoc = {
  tag: 'Lifts',
  summary: 'Session lifts',
  methods: {
    GET: {
      summary:
        'The lifts of a session as the caller sees them (names as "Anna K." before agreement; phones only to the two sides).',
      responses: [{ status: 200, description: 'The session lifts', schema: viewSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `lifts.use`', schema: errorSchema },
        { status: 404, description: '`lifts_disabled`, `lifts_session_not_found`', schema: errorSchema },
      ],
    },
  },
}
