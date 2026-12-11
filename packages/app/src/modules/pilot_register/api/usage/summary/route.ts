// `GET /api/pilot_register/usage/summary` (operator usage statistics spec *API* table, REQ-US04, DD-US08; #1397): the
// comparison by group — per register status and "Staging pilot", the number of watched clubs and the median of each
// headline value over the last 7 or 30 club days or a calendar month. Unmarked not counted rows are never compared; a
// club is grouped by its status today. Reads only register and usage rows of the operator scope.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { usageSummaryQuerySchema } from '../../../data/validators'
import { STAGING_PILOT_GROUP } from '../../../lib/staging-pilot'
import { PILOT_STATUSES } from '../../../lib/status'
import { SUMMARY_PERIODS } from '../../../lib/usage-summary'
import { usageSummary } from '../../../services/usage'
import { NO_STORE, errorSchema, operatorContext, operatorErrors } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['pilot_register.view'] },
}

export async function GET(request: Request): Promise<Response> {
  const operator = await operatorContext(request)
  if (operator instanceof Response) return operator
  try {
    const query = usageSummaryQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const summary = await usageSummary(operator.ctx.container, operator.scope, query.period, query.month)
    return Response.json(summary, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'pilot_register.usage.summary')
  }
}

const median = z.number().nullable()

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: 'Usage comparison by group',
  methods: {
    GET: {
      summary: 'Compare the groups of watched clubs',
      description:
        'Per group (register status or `staging_pilot`): the number of watched clubs and the medians of the accounts active in 7 days, sessions held per week, the share of sessions with attendance recorded (percent), payments recorded per week and messages per week. Absent values are null. Operator tenant only.',
      query: usageSummaryQuerySchema,
      responses: [
        {
          status: 200,
          description: 'The comparison',
          schema: z.object({
            period: z.object({ kind: z.enum(SUMMARY_PERIODS), from: z.string(), to: z.string() }),
            groups: z.array(
              z.object({
                group: z.enum([...PILOT_STATUSES, STAGING_PILOT_GROUP]),
                clubs: z.number().int(),
                active7d: median,
                sessionsPerWeek: median,
                attendanceShare: median,
                paymentsPerWeek: median,
                messagesPerWeek: median,
              }),
            ),
          }),
        },
      ],
      errors: [...operatorErrors, { status: 400, description: 'Invalid query', schema: errorSchema }],
    },
  },
}
