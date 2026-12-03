// `GET|PUT /api/web_push/preferences` (web push spec REQ-WP04; #1123): the caller's categories and quiet hours (the
// defaults before the first save); a save carries the `updatedAt` it read and answers 409 `version_conflict` when stale.
import { z } from 'zod'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { readPreferences, type PreferencesView } from '../../services/preferences'
import { NO_STORE, UNAUTHORIZED, UNAUTHORIZED_ERROR, errorSchema, ownContext, runCommand } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['web_push.use'] },
  PUT: { requireAuth: true, requireFeatures: ['web_push.use'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const own = await ownContext(request)
    if (!own) return UNAUTHORIZED()
    const em = own.ctx.container.resolve<EntityManager>('em').fork()
    return Response.json(await readPreferences(em, own.scope, own.userId), { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'web_push.preferences.read')
  }
}

export async function PUT(request: Request): Promise<Response> {
  try {
    const own = await ownContext(request)
    if (!own) return UNAUTHORIZED()
    const body: unknown = await request.json().catch(() => ({}))
    const result = await runCommand<{ view: PreferencesView }>(own, 'web_push.preferences.update', body)
    return Response.json(result.view)
  } catch (error: unknown) {
    return errorResponse(error, 'web_push.preferences.update')
  }
}

const preferencesSchema = z.object({
  categories: z.record(z.string(), z.boolean()),
  quietEnabled: z.boolean(),
  quietStart: z.string(),
  quietEnd: z.string(),
  offerDismissedAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Push notifications',
  summary: 'Push preferences',
  methods: {
    GET: {
      summary: 'The caller’s push categories and quiet hours.',
      responses: [{ status: 200, description: 'Preferences', schema: preferencesSchema }],
      errors: [UNAUTHORIZED_ERROR],
    },
    PUT: {
      summary: 'Change the caller’s push categories and quiet hours (optimistic lock on `updatedAt`).',
      requestBody: {
        contentType: 'application/json',
        schema: z.object({
          updatedAt: z.string().nullable(),
          categories: z.record(z.string(), z.boolean()).optional(),
          quietEnabled: z.boolean().optional(),
          quietStart: z.string().optional(),
          quietEnd: z.string().optional(),
          offerDismissed: z.boolean().optional(),
        }),
      },
      responses: [{ status: 200, description: 'Saved', schema: preferencesSchema }],
      errors: [
        { status: 400, description: '`invalid_preferences`', schema: errorSchema },
        UNAUTHORIZED_ERROR,
        { status: 409, description: '`version_conflict`', schema: errorSchema },
      ],
    },
  },
}
