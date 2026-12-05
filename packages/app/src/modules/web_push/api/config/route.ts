// `GET /api/web_push/config` (web push spec REQ-WP02, REQ-WP11; #1123): whether push is available on this instance
// (and why not), the public VAPID key the browser subscribes with, and the categories the profile shows: phase 2
// (#1124) adds messages, attendance and — only while the club has lifts on — lifts; phase 3 (#1125) adds reminders.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { shownCategories } from '../../lib/categories'
import { clubLiftsOn } from '../../services/directory'
import { pushAvailability } from '../../services/vapid'
import { NO_STORE, UNAUTHORIZED, UNAUTHORIZED_ERROR, ownContext } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['web_push.use'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const own = await ownContext(request)
    if (!own) return UNAUTHORIZED()
    const availability = await pushAvailability()
    const categories = shownCategories(await clubLiftsOn(own.ctx.container, own.scope))
    return Response.json(
      availability.available
        ? { available: true, publicKey: availability.keys.publicKey, categories }
        : { available: false, reason: availability.reason, categories },
      { headers: NO_STORE },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'web_push.config')
  }
}

const configSchema = z.object({
  available: z.boolean(),
  reason: z.enum(['switched_off', 'keys_missing']).optional(),
  publicKey: z.string().optional(),
  categories: z.array(z.string()),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Push notifications',
  summary: 'Push configuration',
  methods: {
    GET: {
      summary: 'Whether push is available on this instance, the public VAPID key and the categories.',
      responses: [{ status: 200, description: 'Configuration', schema: configSchema }],
      errors: [UNAUTHORIZED_ERROR],
    },
  },
}
