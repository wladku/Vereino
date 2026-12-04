// `GET /api/web_push/config` (web push spec REQ-WP02, REQ-WP11; #1123): whether push is available on this instance
// (and why not), the public VAPID key the browser subscribes with, and the categories the profile shows.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { PUSH_CATEGORIES } from '../../lib/categories'
import { pushAvailability } from '../../services/vapid'
import { NO_STORE, UNAUTHORIZED, UNAUTHORIZED_ERROR, ownContext } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['web_push.use'] },
}

/** Phase 1 pushes session changes only; the other categories are shown once their pushes ship (phases 2 and 3). */
const SHOWN_CATEGORIES = PUSH_CATEGORIES.filter((category) => category === 'session_changes')

export async function GET(request: Request): Promise<Response> {
  try {
    const own = await ownContext(request)
    if (!own) return UNAUTHORIZED()
    const availability = await pushAvailability()
    return Response.json(
      availability.available
        ? { available: true, publicKey: availability.keys.publicKey, categories: SHOWN_CATEGORIES }
        : { available: false, reason: availability.reason, categories: SHOWN_CATEGORIES },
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
