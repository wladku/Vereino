// `POST /api/activities/cover-requests/{id}/confirm` — `activities.cover_requests.confirm` (coach substitutions spec *API* row; #1581).
// A coordinator of the session’s section or an administrator confirms an accepted request: the acceptor becomes the session’s coach with a `substitute_assigned` history entry, as a direct assignment would write. `updatedAt` is the version the client read.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { CoverRequestCommandResult } from '../../../../commands/cover-requests'
import { coverRequestDecisionSchema } from '../../../../data/validators'
import { conflictErrorSchema, coverRequestWriteResultSchema, errorSchema } from '../../../shared'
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
      'activities.cover_requests.confirm',
      {
        input: { ...(typeof body === 'object' && body !== null ? body : {}), id },
        ctx,
      },
    )
    return Response.json(coverRequestWriteResult(result))
  } catch (error: unknown) {
    return errorResponse(error, 'activities.cover_requests.confirm')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Confirm a cover',
  methods: {
    POST: {
      summary: 'Confirm a cover',
      description:
        'A coordinator of the session’s section or an administrator confirms an accepted request: the acceptor becomes the session’s coach with a `substitute_assigned` history entry, as a direct assignment would write. `updatedAt` is the version the client read.',
      requestBody: { contentType: 'application/json', schema: coverRequestDecisionSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'The request after the write', schema: coverRequestWriteResultSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        {
          status: 409,
          description:
            '`cover_request_changed` (not accepted any more, another version, or the session changed), `occurrence_coach_conflict` with `conflicts`',
          schema: conflictErrorSchema,
        },
        {
          status: 422,
          description: '`cover_not_candidate` (the acceptor is no longer a coach of the club)',
          schema: errorSchema,
        },
      ],
    },
  },
}
