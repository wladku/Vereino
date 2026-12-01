// `GET|PUT /api/pilot_register/pilots/{id}` (pilot register spec *API* table, REQ-PR02…REQ-PR05; #993): one register
// row with its note; the operator's edit of start, length, first paid month, agreed tier, counted, status and note,
// with a reason and the row's `updatedAt` (command `pilot_register.pilots.update`).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { pilotRegisterErrors } from '../../errors'
import { pilotUpdateSchema } from '../../../data/validators'
import { readPilot } from '../../../services/register'
import {
  NO_STORE,
  errorSchema,
  operatorContext,
  operatorErrors,
  pilotDetailSchema,
  pilotIdOf,
  runPilotCommand,
  writeErrors,
  type RouteContext,
} from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['pilot_register.view'] },
  PUT: { requireAuth: true, requireFeatures: ['pilot_register.manage'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const operator = await operatorContext(request)
  if (operator instanceof Response) return operator
  try {
    const id = await pilotIdOf(context)
    const detail = id ? await readPilot(operator.ctx.container, operator.scope, id) : null
    if (!detail) return await pilotRegisterErrors.throw('pilot_not_found')
    return Response.json(detail, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'pilot_register.pilots.read')
  }
}

export function PUT(request: Request, context: RouteContext): Promise<Response> {
  return runPilotCommand(request, context, 'pilot_register.pilots.update', 'pilot_register.pilots.update')
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: 'Pilot register row',
  pathParams: z.object({ id: z.uuid() }),
  methods: {
    GET: {
      summary: 'Read one club of the pilot register',
      description: 'The row with its computed dates and the operator note. Operator tenant only.',
      responses: [{ status: 200, description: 'The row', schema: pilotDetailSchema }],
      errors: [...operatorErrors, { status: 404, description: 'Unknown row', schema: errorSchema }],
    },
    PUT: {
      summary: 'Change a club of the pilot register',
      description:
        'Changes any of start date, length (1–36 months), first paid month (a first day of a month; null returns to the computed one), agreed tier, counted, status (a correction to `pilot`, `deciding`, `paid` or `ended`) and note, with a reason (1–500 characters) logged in the history. The end and the first paid month are recomputed.',
      requestBody: { schema: pilotUpdateSchema },
      responses: [{ status: 200, description: 'The changed row', schema: pilotDetailSchema }],
      errors: writeErrors,
    },
  },
}
