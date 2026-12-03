// `GET`, `PUT /api/duties/settings` → `duties.settings.update` (volunteer duty spec REQ-VD01, VD-D02, B-D1; #1126): the
// club administrator reads and changes the switch and the withdrawal cut-off (0–168 hours, default 24). Switching off
// closes every future open slot and tells its volunteers; the change is in the action log and can be undone. Both
// answer while duties are off: this is where they are switched on.
import { z } from 'zod'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import type { DutiesSettingsResult } from '../../commands/settings'
import { readSettings } from '../../services/session'
import { NO_STORE, UNAUTHORIZED, errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['duties.settings.manage'] },
  PUT: { requireAuth: true, requireFeatures: ['duties.settings.manage'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return UNAUTHORIZED()
    const settings = await readSettings(ctx.container.resolve<EntityManager>('em').fork(), scope)
    return Response.json(
      {
        enabled: settings.enabled,
        withdrawCutoffHours: settings.withdrawCutoffHours,
        updatedAt: settings.updatedAt ? settings.updatedAt.toISOString() : null,
      },
      { headers: NO_STORE },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'duties.settings.read')
  }
}

export async function PUT(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return UNAUTHORIZED()
    const body: unknown = await request.json().catch(() => ({}))
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, DutiesSettingsResult>('duties.settings.update', { input: body ?? {}, ctx })
    return Response.json({
      enabled: result.enabled,
      withdrawCutoffHours: result.withdrawCutoffHours,
      updatedAt: result.updatedAt,
      closedSlots: result.closedSlots,
    })
  } catch (error: unknown) {
    return errorResponse(error, 'duties.settings.update')
  }
}

const settingsSchema = z.object({
  enabled: z.boolean(),
  withdrawCutoffHours: z.number().int(),
  updatedAt: z.string().nullable(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Duties settings',
  methods: {
    GET: {
      summary: 'The duties switch and the withdrawal cut-off of the club (club administrator).',
      responses: [{ status: 200, description: 'The settings', schema: settingsSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `duties.settings.manage`', schema: errorSchema },
      ],
    },
    PUT: {
      summary: 'Switches duties on or off and sets the cut-off; off closes future slots and tells their volunteers.',
      requestBody: {
        contentType: 'application/json',
        schema: z.object({
          enabled: z.boolean().optional(),
          withdrawCutoffHours: z.number().int().min(0).max(168).optional(),
          updatedAt: z.string().optional(),
        }),
      },
      responses: [
        {
          status: 200,
          description: 'The new settings',
          schema: settingsSchema.extend({ updatedAt: z.string(), closedSlots: z.number().int() }),
        },
      ],
      errors: [
        { status: 400, description: 'Invalid input, `lock_token_required`', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `duties.settings.manage`', schema: errorSchema },
        { status: 409, description: '`optimistic_lock_conflict`', schema: errorSchema },
      ],
    },
  },
}
