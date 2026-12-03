// `DELETE /api/web_push/subscriptions/{id}` (web push spec REQ-WP03; #1123): remove one of the caller's devices;
// another person's device, one of another club or an unknown id answers 404.
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { webPushErrors } from '../../errors'
import {
  UNAUTHORIZED,
  UNAUTHORIZED_ERROR,
  errorSchema,
  ownContext,
  routeParam,
  runCommand,
  type RouteContext,
} from '../../shared'

export const metadata = {
  DELETE: { requireAuth: true, requireFeatures: ['web_push.use'] },
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  try {
    const own = await ownContext(request)
    if (!own) return UNAUTHORIZED()
    const id = await routeParam(context, 'id')
    if (!UUID.test(id)) return await webPushErrors.throw('subscription_not_found')
    await runCommand(own, 'web_push.subscriptions.remove', { id })
    return new Response(null, { status: 204 })
  } catch (error: unknown) {
    return errorResponse(error, 'web_push.subscriptions.remove')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Push notifications',
  summary: 'Remove a push device',
  methods: {
    DELETE: {
      summary: 'Remove one of the caller’s devices.',
      responses: [{ status: 204, description: 'Removed' }],
      errors: [UNAUTHORIZED_ERROR, { status: 404, description: '`subscription_not_found`', schema: errorSchema }],
    },
  },
}
