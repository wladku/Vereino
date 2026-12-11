// `POST /api/pilot_register/pilots/{id}/staging-pilot` (operator usage statistics spec *API* table, REQ-US06, DD-US11;
// #1396): command `pilot_register.pilots.set_staging_pilot`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { pilotStagingPilotSchema } from '../../../../data/validators'
import { errorSchema, pilotDetailSchema, runPilotCommand, writeErrors, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['pilot_register.manage'] },
}

export function POST(request: Request, context: RouteContext): Promise<Response> {
  return runPilotCommand(
    request,
    context,
    'pilot_register.pilots.set_staging_pilot',
    'pilot_register.pilots.set_staging_pilot',
  )
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: 'Mark or unmark a staging pilot',
  pathParams: z.object({ id: z.uuid() }),
  methods: {
    POST: {
      summary: 'Mark or unmark a staging pilot',
      description:
        'Marks a not counted row on a non-production instance as a staging pilot (full usage statistics), or removes the mark, with a reason in the audit log. Changes nothing else on the row: `counted`, dates, status, reminders and the lapse stay as they are.',
      requestBody: { schema: pilotStagingPilotSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'The row', schema: pilotDetailSchema }],
      errors: [
        ...writeErrors,
        {
          status: 409,
          description: 'Marking a counted row or on a production instance (`staging_pilot_not_allowed`)',
          schema: errorSchema,
        },
      ],
    },
  },
}
