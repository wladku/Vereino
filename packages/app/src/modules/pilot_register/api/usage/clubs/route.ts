// `GET /api/pilot_register/usage/clubs` (operator usage statistics spec *API* table, REQ-US03, REQ-US06; #1400): the
// operator's usage list, one row per register row of the operator scope with its stored usage counts; `counted`
// `watched` (default: counted rows and staging pilots) or `not_counted`, `group`, `q`, `sort`; paged. Reads only rows
// of the operator scope (register and usage rows), never a club's.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { usageListQuerySchema } from '../../../data/validators'
import { PILOT_STATUSES } from '../../../lib/status'
import { listUsage } from '../../../services/usage'
import { NO_STORE, errorSchema, operatorContext, operatorErrors } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['pilot_register.view'] },
}

export async function GET(request: Request): Promise<Response> {
  const operator = await operatorContext(request)
  if (operator instanceof Response) return operator
  try {
    const query = usageListQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const list = await listUsage(operator.ctx.container, operator.scope, query)
    return Response.json(list, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'pilot_register.usage.list')
  }
}

const day = z.string().nullable()

const usageClubSchema = z.object({
  pilotId: z.uuid(),
  clubName: z.string(),
  clubSlug: z.string().nullable(),
  status: z.enum(PILOT_STATUSES),
  counted: z.boolean(),
  stagingPilot: z.boolean(),
  group: z
    .enum([...PILOT_STATUSES, 'staging_pilot'])
    .nullable()
    .describe('The register status of a counted row, `staging_pilot`, or null for an unmarked not counted row'),
  latestDay: day.describe('The latest club day with a stored count'),
  lastStaffSignInDay: day.describe('The club day of the latest sign-in of a club administrator or coach'),
  active7d: z.number().int().nullable().describe('Accounts signed in during the last 7 days (`signins_7d.any`)'),
  active7dTrend: z
    .object({ direction: z.enum(['up', 'down', 'flat']), percent: z.number().int().nullable() })
    .nullable()
    .describe('Against the value 7 days earlier: up from +10 %, down from −10 %'),
  sessionsHeld7d: z.number().int().nullable(),
  sessionsAttendance7d: z.number().int().nullable(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: 'Usage statistics of the clubs',
  methods: {
    GET: {
      summary: 'List the usage of the clubs',
      description:
        'Every club of the pilot register with its usage counts: last staff sign-in, accounts signed in during the last 7 days with the trend, sessions held and with attendance recorded during the last 7 days. Counts only, nothing about a person. Operator tenant only.',
      query: usageListQuerySchema,
      responses: [
        {
          status: 200,
          description: 'The usage page',
          schema: z.object({
            items: z.array(usageClubSchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
            dataUpTo: day.describe('The latest stored day of any listed club'),
          }),
        },
      ],
      errors: [...operatorErrors, { status: 400, description: 'Invalid query', schema: errorSchema }],
    },
  },
}
