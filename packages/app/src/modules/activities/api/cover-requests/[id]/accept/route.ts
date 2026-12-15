// `POST /api/activities/cover-requests/{id}/accept` — `activities.cover_requests.accept` (coach substitutions spec *API* row; #1581).
// The caller — a free coach candidate of the club on the session date, not the requester — accepts an open request before its deadline (2 h before the start). The first acceptance wins. Under the club setting `cover_confirmation = automatic` the acceptance takes effect at once (`status: confirmed`, the caller becomes the session’s coach); otherwise the coordinators are asked to confirm.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { CoverRequestCommandResult } from '../../../../commands/cover-requests'
import { coverRequestDecisionSchema } from '../../../../data/validators'
import { conflictErrorSchema, coverRequestWriteResultSchema, errorSchema } from '../../../shared'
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
      'activities.cover_requests.accept',
      {
        input: { ...(typeof body === 'object' && body !== null ? body : {}), id },
        ctx,
      },
    )
    return Response.json(coverRequestWriteResult(result))
  } catch (error: unknown) {
    return errorResponse(error, 'activities.cover_requests.accept')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Take over a colleague’s session',
  methods: {
    POST: {
      summary: 'Take over a colleague’s session',
      description:
        'The caller — a free coach candidate of the club on the session date, not the requester — accepts an open request before its deadline (2 h before the start). The first acceptance wins. Under the club setting `cover_confirmation = automatic` the acceptance takes effect at once (`status: confirmed`, the caller becomes the session’s coach); otherwise the coordinators are asked to confirm.',
      requestBody: { contentType: 'application/json', schema: coverRequestDecisionSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'The request after the write', schema: coverRequestWriteResultSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        {
          status: 409,
          description:
            '`cover_request_taken` (someone was faster), `cover_request_withdrawn`, `cover_request_expired`, `cover_request_superseded` (the request ended: withdrawn, expired at the deadline, or the session was cancelled, moved or got another coach), `cover_request_changed` (past the deadline), `occurrence_coach_conflict` with `conflicts` (the caller is busy then)',
          schema: conflictErrorSchema,
        },
        { status: 422, description: '`cover_not_candidate`', schema: errorSchema },
      ],
    },
  },
}
