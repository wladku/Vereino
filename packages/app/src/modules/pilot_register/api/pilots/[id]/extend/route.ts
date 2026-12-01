// `POST /api/pilot_register/pilots/{id}/extend` (pilot register spec *API* table, REQ-PR05; #993): command
// `pilot_register.pilots.extend`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { pilotExtendSchema } from '../../../../data/validators'
import { pilotDetailSchema, runPilotCommand, writeErrors, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['pilot_register.manage'] },
}

export function POST(request: Request, context: RouteContext): Promise<Response> {
  return runPilotCommand(request, context, 'pilot_register.pilots.extend', 'pilot_register.pilots.extend')
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: 'Extend a pilot',
  pathParams: z.object({ id: z.uuid() }),
  methods: {
    POST: {
      summary: 'Extend a pilot',
      description:
        'Adds 1–12 months with a reason; after the end the extension counts from today. The status returns to `pilot`; refused for a club awaiting activation, paid or ended; 400 `length_too_long` above 36 months.',
      requestBody: { schema: pilotExtendSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'The changed row', schema: pilotDetailSchema }],
      errors: writeErrors,
    },
  },
}
