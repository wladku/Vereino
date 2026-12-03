// `POST /api/web_push/clicks` (web push spec *API* → clicks, the click-through metric; #1123): the service worker
// reports a tap on a push when a session exists; `clicked_at` is set once on the caller's own row, else 404.
import { z } from 'zod'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { webPushErrors } from '../errors'
import { clickInputSchema } from '../../data/validators'
import { recordClick } from '../../services/own-rows'
import { UNAUTHORIZED, UNAUTHORIZED_ERROR, errorSchema, ownContext } from '../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['web_push.use'] },
}

export async function POST(request: Request): Promise<Response> {
  try {
    const own = await ownContext(request)
    if (!own) return UNAUTHORIZED()
    const parsed = clickInputSchema.safeParse(await request.json().catch(() => ({})))
    if (!parsed.success) return await webPushErrors.throw('delivery_not_found')
    const em = own.ctx.container.resolve<EntityManager>('em').fork()
    await recordClick(em, own.scope, own.userId, parsed.data.deliveryId)
    return new Response(null, { status: 204 })
  } catch (error: unknown) {
    return errorResponse(error, 'web_push.clicks')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Push notifications',
  summary: 'Push click',
  methods: {
    POST: {
      summary: 'Record a tap on a push of the caller.',
      requestBody: { contentType: 'application/json', schema: z.object({ deliveryId: z.uuid() }) },
      responses: [{ status: 204, description: 'Recorded' }],
      errors: [UNAUTHORIZED_ERROR, { status: 404, description: '`delivery_not_found`', schema: errorSchema }],
    },
  },
}
