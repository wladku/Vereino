// `POST /api/lifts/notice` → `lifts.notice.acknowledge` (parent lifts spec REQ-LF11; #922): the caller acknowledges the
// current private-arrangement notice once before their first offer, request, proposal or acceptance.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { assertLiftsOn } from '../../services/session'
import { RATE_LIMITED_ERROR, UNAUTHORIZED, errorSchema, limitLiftsWrite } from '../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx?.auth?.sub) return UNAUTHORIZED()
    const scope = trustedScopeOf(ctx)
    if (!scope) return UNAUTHORIZED()
    const limited = await limitLiftsWrite(request, ctx.auth)
    if (limited) return limited
    await assertLiftsOn(ctx.container, scope)
    const body: unknown = await request.json().catch(() => ({}))
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, { version: string }>('lifts.notice.acknowledge', { input: body, ctx })
    return Response.json({ ok: true, version: result.version })
  } catch (error: unknown) {
    return errorResponse(error, 'lifts.notice.acknowledge')
  }
}

const bodySchema = z.object({ version: z.string() })

export const openApi: OpenApiRouteDoc = {
  tag: 'Lifts',
  summary: 'Lifts notice',
  methods: {
    POST: {
      summary: 'Acknowledges the current private-arrangement notice (409 `lifts_notice_outdated` for another version).',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [
        { status: 200, description: 'Acknowledged', schema: z.object({ ok: z.literal(true), version: z.string() }) },
      ],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 404, description: '`lifts_disabled`', schema: errorSchema },
        { status: 409, description: '`lifts_notice_outdated`', schema: errorSchema },
        RATE_LIMITED_ERROR,
      ],
    },
  },
}
