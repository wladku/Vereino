// `GET /api/lifts/my` (parent lifts spec M-P3, M-P4, REQ-LF08, REQ-LF09, REQ-LF12; #922): the caller's agreed lifts of
// sessions that have not ended, soonest first, with the counterpart's phone (never for a teenager), and the decisions
// waiting for them. `summary=today` keeps the next lift only (the Today tile). 404 while lifts are off.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { assertLiftsOn } from '../../services/session'
import { readMyLifts } from '../../services/views'
import { UNAUTHORIZED, errorSchema, logPhoneReveals, memberContext } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

const querySchema = z.object({
  summary: z.enum(['today']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const member = await memberContext(request)
    if (!member) return UNAUTHORIZED()
    const timeZone = await assertLiftsOn(member.ctx.container, member.scope)
    const query = querySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    if (!member.personId) {
      return Response.json({
        items: [],
        decisionsWaiting: 0,
        decisions: [],
        total: 0,
        page: 1,
        pageSize: query.pageSize,
        totalPages: 0,
      })
    }
    const result = await readMyLifts(member.ctx.container, member.scope, member.personId, member.wards, timeZone, {
      summary: query.summary === 'today',
      page: query.page,
      pageSize: query.pageSize,
    })
    await logPhoneReveals(member, result.revealed)
    const body: Partial<typeof result> = { ...result }
    delete body.revealed
    return Response.json(body, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'lifts.my')
  }
}

const listSchema = z.object({
  items: z.array(z.object({}).loose()),
  decisionsWaiting: z.number().int(),
  decisions: z.array(z.object({}).loose()),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  totalPages: z.number().int(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Lifts',
  summary: 'My lifts',
  methods: {
    GET: {
      summary: 'The caller’s agreed lifts of upcoming sessions and the decisions waiting for them.',
      query: querySchema,
      responses: [{ status: 200, description: 'My lifts', schema: listSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 404, description: '`lifts_disabled`', schema: errorSchema },
      ],
    },
  },
}
