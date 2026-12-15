// `POST /api/activities/cover-requests/{id}/decline` — `activities.cover_requests.decline` (coach substitutions spec *API* row; #1581).
// A coordinator of the session’s section or an administrator declines an accepted request; the requester and the acceptor are told, and the session stays with its coach. `reason` is optional and is kept only in the audit log.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { CoverRequestCommandResult } from '../../../../commands/cover-requests'
import { coverRequestDeclineSchema } from '../../../../data/validators'
import { coverRequestWriteResultSchema, errorSchema } from '../../../shared'
import { coverRequestWriteResult } from '../../write-result'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['activities.manage'] },
}

const paramsSchema = z.object({ id: z.uuid() })

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, CoverRequestCommandResult>(
      'activities.cover_requests.decline',
      {
        input: { ...(typeof body === 'object' && body !== null ? body : {}), id },
        ctx,
      },
    )
    return Response.json(coverRequestWriteResult(result))
  } catch (error: unknown) {
    return errorResponse(error, 'activities.cover_requests.decline')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Decline a cover',
  methods: {
    POST: {
      summary: 'Decline a cover',
      description:
        'A coordinator of the session’s section or an administrator declines an accepted request; the requester and the acceptor are told, and the session stays with its coach. `reason` is optional and is kept only in the audit log.',
      requestBody: { contentType: 'application/json', schema: coverRequestDeclineSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'The request after the write', schema: coverRequestWriteResultSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        { status: 409, description: '`cover_request_changed`', schema: errorSchema },
      ],
    },
  },
}
