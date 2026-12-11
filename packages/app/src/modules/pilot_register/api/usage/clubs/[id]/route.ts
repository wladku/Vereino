// `GET /api/pilot_register/usage/clubs/{id}` (operator usage statistics spec *API* table, REQ-US05; #1397): one club's
// usage over a range of at most 400 club days (default the last 90 ending yesterday), per day, ISO week or month — one
// series per catalogue metric (null = no data, a gap) — with the register summary, the quiet state, the last staff
// sign-in and the monthly counts of active players. 404 for a row not in the operator scope. Reads only register,
// snapshot and usage rows of the operator scope.
import { z } from 'zod'
import { USAGE_METRIC_KEYS } from '@vereino/core'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { pilotRegisterErrors } from '../../../errors'
import { usageDetailQuerySchema } from '../../../../data/validators'
import { STAGING_PILOT_GROUP } from '../../../../lib/staging-pilot'
import { PILOT_STATUSES } from '../../../../lib/status'
import { USAGE_GRANULARITIES } from '../../../../lib/usage-detail'
import { usageDetail } from '../../../../services/usage'
import { NO_STORE, errorSchema, operatorContext, operatorErrors, pilotIdOf, type RouteContext } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['pilot_register.view'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const operator = await operatorContext(request)
  if (operator instanceof Response) return operator
  try {
    const id = await pilotIdOf(context)
    if (!id) return await pilotRegisterErrors.throw('pilot_not_found')
    const query = usageDetailQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const detail = await usageDetail(operator.ctx.container, operator.scope, id, query)
    if (detail === null) return await pilotRegisterErrors.throw('pilot_not_found')
    if (detail === 'too_long') return await pilotRegisterErrors.throw('usage_range_too_long')
    if (detail === 'invalid') return Response.json({ error: 'The range ends before it starts' }, { status: 400 })
    return Response.json(detail, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'pilot_register.usage.detail')
  }
}

const day = z.string().nullable()
const point = z.object({ period: z.string(), value: z.number().int().nullable() })

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: 'Usage of one club',
  methods: {
    GET: {
      summary: 'Read one club’s usage over time',
      description:
        'Counts only: one series per catalogue metric over the periods of the range (event metrics summed, rolling metrics the period’s last value; null = no data). At most 400 days. Operator tenant only.',
      query: usageDetailQuerySchema,
      responses: [
        {
          status: 200,
          description: 'The club’s usage',
          schema: z.object({
            pilot: z.object({
              id: z.uuid(),
              clubName: z.string(),
              clubSlug: z.string().nullable(),
              status: z.enum(PILOT_STATUSES),
              counted: z.boolean(),
              stagingPilot: z.boolean(),
              stagingPilotSince: day,
              group: z.enum([...PILOT_STATUSES, STAGING_PILOT_GROUP, 'not_counted']),
              startDate: day,
              endDate: day,
              agreedTierLabel: z.string().nullable(),
              clubDeleted: z.boolean(),
              quietSince: day,
            }),
            lastStaffSignInDay: day,
            latestDay: day,
            from: z.string(),
            to: z.string(),
            granularity: z.enum(USAGE_GRANULARITIES),
            periods: z.array(z.string()),
            series: z.object(Object.fromEntries(USAGE_METRIC_KEYS.map((key) => [key, z.array(point)]))),
            activePlayers: z.array(
              z.object({ month: z.string(), value: z.number().int(), tierLabel: z.string().nullable() }),
            ),
          }),
        },
      ],
      errors: [
        ...operatorErrors,
        { status: 400, description: 'Invalid query or `usage_range_too_long`', schema: errorSchema },
        { status: 404, description: '`pilot_not_found`', schema: errorSchema },
      ],
    },
  },
}
