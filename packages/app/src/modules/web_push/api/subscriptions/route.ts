// `GET|POST|DELETE /api/web_push/subscriptions` (web push spec REQ-WP01, REQ-WP03, REQ-WP08; #1123): the caller's
// devices; subscribe this device (upsert by endpoint: 201 new, 200 known — confirmed, moved to the caller when another
// user of the club held it); remove this device by its endpoint (the sign-out hook).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { listDevices } from '../../services/own-rows'
import { NO_STORE, UNAUTHORIZED, UNAUTHORIZED_ERROR, errorSchema, ownContext, runCommand } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['web_push.use'] },
  POST: { requireAuth: true, requireFeatures: ['web_push.use'] },
  DELETE: { requireAuth: true, requireFeatures: ['web_push.use'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const own = await ownContext(request)
    if (!own) return UNAUTHORIZED()
    const items = await listDevices(own.ctx.container, own.scope, own.userId)
    return Response.json(
      { items, total: items.length, page: 1, pageSize: 50, totalPages: items.length > 0 ? 1 : 0 },
      { headers: NO_STORE },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'web_push.subscriptions.list')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const own = await ownContext(request)
    if (!own) return UNAUTHORIZED()
    const body: unknown = await request.json().catch(() => ({}))
    const result = await runCommand<{ id: string; created: boolean }>(own, 'web_push.subscriptions.upsert', body)
    return Response.json({ ok: true, id: result.id }, { status: result.created ? 201 : 200 })
  } catch (error: unknown) {
    return errorResponse(error, 'web_push.subscriptions.upsert')
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    const own = await ownContext(request)
    if (!own) return UNAUTHORIZED()
    const body: unknown = await request.json().catch(() => ({}))
    const endpoint = body && typeof body === 'object' ? (body as { endpoint?: unknown }).endpoint : undefined
    await runCommand(own, 'web_push.subscriptions.remove', { endpoint })
    return new Response(null, { status: 204 })
  } catch (error: unknown) {
    return errorResponse(error, 'web_push.subscriptions.remove')
  }
}

const deviceSchema = z.object({
  id: z.uuid(),
  deviceLabel: z.string(),
  createdAt: z.string(),
  confirmedAt: z.string(),
})

const subscribeBody = z.object({
  endpoint: z.string(),
  keys: z.object({ p256dh: z.string(), auth: z.string() }),
  deviceLabel: z.string().optional(),
  locale: z.string().optional(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Push notifications',
  summary: 'Own push devices',
  methods: {
    GET: {
      summary: 'The caller’s devices with push on, newest first.',
      responses: [
        {
          status: 200,
          description: 'Devices',
          schema: z.object({
            items: z.array(deviceSchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
          }),
        },
      ],
      errors: [UNAUTHORIZED_ERROR],
    },
    POST: {
      summary: 'Subscribe this device (or confirm it on app start).',
      requestBody: { contentType: 'application/json', schema: subscribeBody },
      responses: [
        { status: 201, description: 'Subscribed', schema: z.object({ ok: z.literal(true), id: z.uuid() }) },
        {
          status: 200,
          description: 'Known endpoint confirmed',
          schema: z.object({ ok: z.literal(true), id: z.uuid() }),
        },
      ],
      errors: [
        { status: 400, description: '`invalid_subscription`, `endpoint_not_allowed`', schema: errorSchema },
        UNAUTHORIZED_ERROR,
        { status: 409, description: '`push_unavailable`', schema: errorSchema },
        {
          status: 429,
          description:
            'The club’s request budget is used up (`VEREINO_CLUB_RATE_LIMIT_POINTS` per window, applied to every authenticated request by the API dispatcher)',
          schema: errorSchema,
        },
      ],
    },
    DELETE: {
      summary: 'Remove this device by its endpoint (sign-out).',
      requestBody: { contentType: 'application/json', schema: z.object({ endpoint: z.string() }) },
      responses: [{ status: 204, description: 'Removed' }],
      errors: [UNAUTHORIZED_ERROR, { status: 404, description: '`subscription_not_found`', schema: errorSchema }],
    },
  },
}
