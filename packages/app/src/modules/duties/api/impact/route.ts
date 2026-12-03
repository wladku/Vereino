// `GET /api/duties/impact` (volunteer duty spec REQ-VD01, B-D1; #1126): what switching duties off would close — the
// future open slots and their distinct volunteers. Read by the settings page before it asks for the confirmation.
// Counts only; answers also while duties are off (all zero then).
import { z } from 'zod'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { impactOf } from '../../services/reconcile'
import { NO_STORE, UNAUTHORIZED, errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['duties.settings.manage'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return UNAUTHORIZED()
    const em = ctx.container.resolve<EntityManager>('em').fork()
    return Response.json(await impactOf(em, scope, new Date()), { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'duties.impact')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Duties switch-off impact',
  methods: {
    GET: {
      summary: 'Counts of what switching duties off would close (club administrator).',
      responses: [
        {
          status: 200,
          description: 'The counts',
          schema: z.object({ futureSlots: z.number().int(), volunteers: z.number().int() }),
        },
      ],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `duties.settings.manage`', schema: errorSchema },
      ],
    },
  },
}
