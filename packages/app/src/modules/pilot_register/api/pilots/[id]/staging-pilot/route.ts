// `POST /api/pilot_register/pilots/{id}/staging-pilot` (operator usage statistics spec *API* table, DD-US11, REQ-US06;
// #1400): command `pilot_register.pilots.set_staging_pilot`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { stagingPilotSchema } from '../../../../data/validators'
import { pilotDetailSchema, runPilotCommand, writeErrors, type RouteContext } from '../../../shared'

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
        'Marks (`stagingPilot: true`) a not counted row on a non-production instance as a staging pilot, so it gets the full usage statistics, or removes the mark; with a reason (1–500 characters) logged in the history. Marking is refused with 409 `staging_pilot_not_allowed` on a production instance and on a counted row. The mark changes nothing else: `counted`, dates, status, reminders and the lapse stay as they are.',
      requestBody: { schema: stagingPilotSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'The changed row', schema: pilotDetailSchema }],
      errors: writeErrors,
    },
  },
}
