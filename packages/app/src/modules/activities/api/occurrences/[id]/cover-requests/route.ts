// `POST /api/activities/occurrences/{id}/cover-requests` — `activities.cover_requests.open` (coach substitutions spec
// REQ-CS01, BR-CS1, J-CS01 step 1; #1581): the session's coach asks a colleague to run a planned session that has not
// started. The session keeps its coach until a substitution is confirmed (DD-CS01); the free coach candidates are
// offered it after commit (in the app and by push).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { CoverRequestCommandResult } from '../../../../commands/cover-requests'
import { coverRequestOpenSchema } from '../../../../data/validators'
import { coverRequestWriteResult } from '../../../cover-requests/write-result'
import { coverRequestWriteResultSchema, errorSchema } from '../../../shared'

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
    const { result } = await commandBus.execute<unknown, CoverRequestCommandResult>('activities.cover_requests.open', {
      input: { ...(typeof body === 'object' && body !== null ? body : {}), id },
      ctx,
    })
    return Response.json(coverRequestWriteResult(result), { status: 201 })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.cover_requests.open')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Ask for cover',
  methods: {
    POST: {
      summary: 'Ask a colleague to run a session',
      description:
        'Only the session’s coach, for a planned session that has not started, and once at a time. The session keeps its coach until a colleague’s acceptance is confirmed. `note` (at most 200 characters, encrypted) is shown to the colleagues the request is offered to.',
      requestBody: { contentType: 'application/json', schema: coverRequestOpenSchema.omit({ id: true }) },
      responses: [{ status: 201, description: 'The open request', schema: coverRequestWriteResultSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 403, description: 'scope_denied, scope_unlinked', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        {
          status: 409,
          description: '`cover_request_exists` (the session already has an open or accepted request)',
          schema: errorSchema,
        },
        {
          status: 422,
          description:
            '`cover_not_allowed` with `details.problem`: `not_coach`, `started`, `not_planned`, `past_deadline` (less than 2 hours before the start)',
          schema: errorSchema,
        },
      ],
    },
  },
}
