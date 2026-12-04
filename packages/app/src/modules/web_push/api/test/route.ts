// `POST /api/web_push/test` (web push spec REQ-WP03; #1123): one test push "Push notifications work" to one of the
// caller's devices; 404 for a device that is not the caller's, 409 while push is unavailable, 429 within a minute.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { webPushErrors } from '../errors'
import { testInputSchema } from '../../data/validators'
import { sendTestPush } from '../../services/own-rows'
import { pushAvailability } from '../../services/vapid'
import { UNAUTHORIZED, UNAUTHORIZED_ERROR, errorSchema, ownContext } from '../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['web_push.use'] },
}

export async function POST(request: Request): Promise<Response> {
  try {
    const own = await ownContext(request)
    if (!own) return UNAUTHORIZED()
    const parsed = testInputSchema.safeParse(await request.json().catch(() => ({})))
    if (!parsed.success) return await webPushErrors.throw('subscription_not_found')
    if (!(await pushAvailability()).available) return await webPushErrors.throw('push_unavailable')
    const id = await sendTestPush(own.ctx.container, own.scope, own.userId, parsed.data.subscriptionId)
    return Response.json({ ok: true, id }, { status: 202 })
  } catch (error: unknown) {
    return errorResponse(error, 'web_push.test.send')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Push notifications',
  summary: 'Test push',
  methods: {
    POST: {
      summary: 'Send one test push to one of the caller’s devices.',
      requestBody: { contentType: 'application/json', schema: z.object({ subscriptionId: z.uuid() }) },
      responses: [{ status: 202, description: 'Queued', schema: z.object({ ok: z.literal(true), id: z.uuid() }) }],
      errors: [
        UNAUTHORIZED_ERROR,
        { status: 404, description: '`subscription_not_found`', schema: errorSchema },
        { status: 409, description: '`push_unavailable`', schema: errorSchema },
        { status: 429, description: '`test_rate_limited`', schema: errorSchema },
      ],
    },
  },
}
