// `GET /api/club_documents/me/pending` (participation declarations spec *API*; REQ-PD03; #1697): how many documents await
// the caller's confirmation, for themself (an adult) or a ward — the Today card's count.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { pendingCount } from '../../../services/views'
import { COMMON_READ_ERRORS, readRoute } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_documents.confirm'] },
}

export async function GET(request: Request): Promise<Response> {
  return readRoute(request, 'club_documents.me.pending', async (caller) => ({
    count: await pendingCount(caller.ctx.container, caller.em, caller.scope, caller.grants, new Date()),
  }))
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Documents awaiting my confirmation',
  methods: {
    GET: {
      summary: 'How many documents await the caller’s confirmation.',
      responses: [{ status: 200, description: 'The count', schema: z.object({ count: z.number().int() }) }],
      errors: COMMON_READ_ERRORS.filter((entry) => entry.status !== 400),
    },
  },
}
