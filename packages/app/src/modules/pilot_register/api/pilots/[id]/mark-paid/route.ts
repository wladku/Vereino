// `POST /api/pilot_register/pilots/{id}/mark-paid` (pilot register spec *API* table, REQ-PR05; #993): command
// `pilot_register.pilots.mark_paid`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { pilotMarkPaidSchema } from '../../../../data/validators'
import { pilotDetailSchema, runPilotCommand, writeErrors, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['pilot_register.manage'] },
}

export function POST(request: Request, context: RouteContext): Promise<Response> {
  return runPilotCommand(request, context, 'pilot_register.pilots.mark_paid', 'pilot_register.pilots.mark_paid')
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: 'Mark a club as paid',
  pathParams: z.object({ id: z.uuid() }),
  methods: {
    POST: {
      summary: 'Mark a club as paid',
      description:
        'Records that the club pays from a first day of a month (on or after the start) by the agreed tier; refused (409 `pilot_invalid_transition`) for a club awaiting activation or ended.',
      requestBody: { schema: pilotMarkPaidSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'The changed row', schema: pilotDetailSchema }],
      errors: writeErrors,
    },
  },
}
