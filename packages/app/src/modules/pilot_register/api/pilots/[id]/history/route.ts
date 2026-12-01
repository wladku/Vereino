// `GET /api/pilot_register/pilots/{id}/history` (pilot register spec *API* table, REQ-PR05; #993): the row's
// action-log entries in the operator scope (who, when, what, why), newest first.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { pilotRegisterErrors } from '../../../errors'
import { pilotHistoryQuerySchema } from '../../../../data/validators'
import { HISTORY_FIELDS } from '../../../../lib/pilot-view'
import { pilotHistory } from '../../../../services/register'
import { NO_STORE, errorSchema, operatorContext, operatorErrors, pilotIdOf, type RouteContext } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['pilot_register.view'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const operator = await operatorContext(request)
  if (operator instanceof Response) return operator
  try {
    const id = await pilotIdOf(context)
    const paging = pilotHistoryQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const history = id ? await pilotHistory(operator.ctx.container, operator.scope, id, paging) : null
    if (!history) return await pilotRegisterErrors.throw('pilot_not_found')
    return Response.json(history, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'pilot_register.pilots.history')
  }
}

const entrySchema = z.object({
  id: z.uuid(),
  createdAt: z.string(),
  action: z.string().describe('`create`, `start`, `update`, `mark_paid`, `extend`, `end` or `club_deleted`'),
  actor: z.string().nullable().describe("The operator's name or e-mail; null for an automatic change"),
  reason: z.string().nullable(),
  changes: z.array(z.object({ field: z.enum(HISTORY_FIELDS), before: z.unknown(), after: z.unknown() })),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: 'Pilot register history',
  pathParams: z.object({ id: z.uuid() }),
  methods: {
    GET: {
      summary: 'Read the history of a club of the pilot register',
      description: 'Every change of the row with who made it, when and why; a changed note shows without its text.',
      query: pilotHistoryQuerySchema,
      responses: [
        {
          status: 200,
          description: 'The history page',
          schema: z.object({
            items: z.array(entrySchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
          }),
        },
      ],
      errors: [...operatorErrors, { status: 404, description: 'Unknown row', schema: errorSchema }],
    },
  },
}
