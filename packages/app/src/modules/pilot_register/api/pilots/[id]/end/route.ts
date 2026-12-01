// `POST /api/pilot_register/pilots/{id}/end` (pilot register spec *API* table, REQ-PR05; #993): command
// `pilot_register.pilots.end`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { pilotEndSchema } from '../../../../data/validators'
import { pilotDetailSchema, runPilotCommand, writeErrors, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['pilot_register.manage'] },
}

export function POST(request: Request, context: RouteContext): Promise<Response> {
  return runPilotCommand(request, context, 'pilot_register.pilots.end', 'pilot_register.pilots.end')
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: 'Mark a pilot as ended',
  pathParams: z.object({ id: z.uuid() }),
  methods: {
    POST: {
      summary: 'Mark a pilot as ended',
      description:
        'Records with a reason that the club has left (offboarding is a separate shell step); refused for an ended club.',
      requestBody: { schema: pilotEndSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'The changed row', schema: pilotDetailSchema }],
      errors: writeErrors,
    },
  },
}
