// `GET /api/pilot_register/pilots` (pilot register spec *API* table, REQ-PR04; #993): the operator's list of clubs with
// status, dates, days left and the latest count; filters `status`, `endingWithinDays`, `counted`, `q`; paged.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { pilotListQuerySchema } from '../../data/validators'
import { listPilots } from '../../services/register'
import { NO_STORE, operatorContext, operatorErrors, pilotViewSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['pilot_register.view'] },
}

export async function GET(request: Request): Promise<Response> {
  const operator = await operatorContext(request)
  if (operator instanceof Response) return operator
  try {
    const query = pilotListQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const list = await listPilots(operator.ctx.container, operator.scope, query)
    return Response.json(list, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'pilot_register.pilots.list')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: 'Pilot register',
  methods: {
    GET: {
      summary: 'List the clubs of the pilot register',
      description:
        'Every club with its pilot status, start, end, days left, first paid month, price guarantee and latest count, nearest end first. `counted` is `true` (default: counted rows), `false` (rows not counted) or `all`. Operator tenant only.',
      query: pilotListQuerySchema,
      responses: [
        {
          status: 200,
          description: 'The register page',
          schema: z.object({
            items: z.array(pilotViewSchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
          }),
        },
      ],
      errors: operatorErrors,
    },
  },
}
