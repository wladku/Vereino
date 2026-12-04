// `GET /api/open_events/summary` (open tournaments spec M-OE1 tile; #1112): the new and waiting entries of the club
// events the caller organises (BR-OE5), for the Today tile. A holder of `open_events.entries.manage` who organises no
// event gets an empty summary, never a 403 or 404 (the Today page shows no refusal, `ISSUE-483`).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { entrySummary } from '../../services/entry-views'
import { NO_STORE, errorSchema, memberContext } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const member = await memberContext(request)
    if (!member.ok) return member.error
    const summary = await entrySummary({ container: member.ctx.container, scope: member.scope, grants: member.grants })
    return Response.json(summary, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.summary')
  }
}

const summarySchema = z.object({
  newEntries: z.number().int(),
  waiting: z.number().int(),
  events: z.number().int().describe('Events with new or waiting entries'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Entries waiting for the organiser',
  methods: {
    GET: {
      summary: 'New and waiting entries of the events the caller organises',
      responses: [{ status: 200, description: 'The summary', schema: summarySchema }],
      errors: [{ status: 401, description: 'Not signed in', schema: errorSchema }],
    },
  },
}
