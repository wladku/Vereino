// `GET /api/duties/status` (volunteer duty spec REQ-VD01, *UI and Interaction Contracts*; #1126): whether the club has
// duties on. The one duties route that answers while duties are off (200 `{ enabled: false }`, never 404), so a widget on
// a `/club` spot reads the switch before its first duties read and never triggers a refused call.
import { z } from 'zod'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { readSettings } from '../../services/session'
import { NO_STORE, UNAUTHORIZED, callerContext, errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['duties.use'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const caller = await callerContext(request)
    if (!caller) return UNAUTHORIZED()
    const settings = await readSettings(caller.ctx.container.resolve<EntityManager>('em').fork(), caller.scope)
    return Response.json({ enabled: settings.enabled }, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'duties.status')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Duties switch',
  methods: {
    GET: {
      summary: 'Whether the club has volunteer duties on (any member; never 404).',
      responses: [{ status: 200, description: 'The switch', schema: z.object({ enabled: z.boolean() }) }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `duties.use`', schema: errorSchema },
      ],
    },
  },
}
