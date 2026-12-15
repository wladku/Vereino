// `POST /api/activities/cover-requests/{id}/withdraw` — `activities.cover_requests.withdraw` (coach substitutions spec *API* row; #1581).
// The requester ends their own open or accepted request. `updatedAt` is the version the client read.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { CoverRequestCommandResult } from '../../../../commands/cover-requests'
import { coverRequestDecisionSchema } from '../../../../data/validators'
import { coverRequestWriteResultSchema, errorSchema } from '../../../shared'
import { coverRequestWriteResult } from '../../write-result'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['activities.coach'] },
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
      'activities.cover_requests.withdraw',
      {
        input: { ...(typeof body === 'object' && body !== null ? body : {}), id },
        ctx,
      },
    )
    return Response.json(coverRequestWriteResult(result))
  } catch (error: unknown) {
    return errorResponse(error, 'activities.cover_requests.withdraw')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Withdraw a cover request',
  methods: {
    POST: {
      summary: 'Withdraw a cover request',
      description: 'The requester ends their own open or accepted request. `updatedAt` is the version the client read.',
      requestBody: { contentType: 'application/json', schema: coverRequestDecisionSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'The request after the write', schema: coverRequestWriteResultSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 403, description: 'scope_denied (not the requester)', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        { status: 409, description: '`cover_request_changed`', schema: errorSchema },
      ],
    },
  },
}
