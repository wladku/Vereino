// `GET /api/pilot_register/usage/clubs` (operator usage statistics spec *API* table, REQ-US03, REQ-US06; #1396): the
// operator's usage list — one item per register row with its group, the last staff sign-in, the accounts signed in
// during the last 7 days with the trend, and the sessions held and with attendance recorded over the last 7 club days.
// Reads only register and usage rows of the operator scope. Phase 2 (#1397): the quiet flag (`quietSince`), the `quiet`
// filter and the default sort quiet first.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { usageListQuerySchema } from '../../../data/validators'
import { STAGING_PILOT_GROUP } from '../../../lib/staging-pilot'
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
    const list = await listUsage(operator.ctx.container, operator.scope, {
      set: query.counted,
      group: query.group,
      quiet: query.quiet,
      q: query.q,
      sort: query.sort,
      dir: query.dir,
      page: query.page,
      pageSize: query.pageSize,
    })
    return Response.json(list, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'pilot_register.usage.list')
  }
}

const day = z.string().nullable()

const usageItemSchema = z.object({
  pilotId: z.uuid(),
  clubName: z.string(),
  clubSlug: z.string().nullable(),
  status: z.enum(PILOT_STATUSES),
  counted: z.boolean(),
  stagingPilot: z.boolean(),
  clubDeleted: z.boolean(),
  quietSince: day.describe('The first day of the current "gone quiet" spell; null: not quiet (#1397)'),
  group: z.enum([...PILOT_STATUSES, STAGING_PILOT_GROUP, 'not_counted']),
  latestDay: day.describe('The latest club day with a stored count'),
  lastStaffSignInDay: day.describe('The day a coach or administrator last signed in; null: never or no data'),
  active7d: z.number().int().nullable().describe('Accounts signed in during the last 7 days (latest day)'),
  active7dTrend: z.enum(['up', 'down', 'flat']).nullable().describe('Against the value 7 days earlier'),
  active7dTrendPercent: z.number().int().nullable(),
  sessionsHeld7d: z.number().int().nullable(),
  sessionsAttendance7d: z.number().int().nullable(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: 'Usage statistics',
  methods: {
    GET: {
      summary: 'List the clubs with their usage',
      description:
        'Counts only, per club: no person, name or amount. `counted` is `watched` (counted rows and staging pilots, default) or `not_counted`. Absent data is null, never 0. Operator tenant only.',
      query: usageListQuerySchema,
      responses: [
        {
          status: 200,
          description: 'The usage page',
          schema: z.object({
            items: z.array(usageItemSchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
            dataUpTo: day.describe('The latest club day stored for any listed row'),
          }),
        },
      ],
      errors: [...operatorErrors, { status: 400, description: 'Invalid query', schema: errorSchema }],
    },
  },
}
