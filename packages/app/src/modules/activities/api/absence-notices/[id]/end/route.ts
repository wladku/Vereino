// `POST /api/activities/absence-notices/{id}/end` (absence notices spec *API* row `activities.absence_notice.end`;
// REQ-AN05; #1420): "back from" a day (default today): the notice ends the day before and the later sessions get
// their declaration back to no answer where the row still holds the notice's.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { AbsenceNoticeCommandResult } from '../../../../commands/absence-notices'
import { absenceNoticeEndSchema } from '../../../../data/validators'
import { absenceNoticeWriteResultSchema, errorSchema } from '../../../shared'
import { absenceNoticeWriteResult } from '../../write-result'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['activities.attendance.declare'] },
}

const paramsSchema = z.object({ id: z.uuid() })

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, AbsenceNoticeCommandResult>(
      'activities.absence_notice.end',
      { input: { ...(typeof body === 'object' && body !== null ? body : {}), id }, ctx },
    )
    return Response.json(absenceNoticeWriteResult(result))
  } catch (error: unknown) {
    return errorResponse(error, 'activities.absence_notice.end')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'End an absence notice',
  methods: {
    POST: {
      summary: 'Back from a day',
      description:
        '`backOn` (default today, club zone) must be after the notice’s start; `updatedAt` is the version the client read.',
      requestBody: { contentType: 'application/json', schema: absenceNoticeEndSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'The ended notice', schema: absenceNoticeWriteResultSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        { status: 409, description: 'optimistic_lock_conflict, activities_absence_notice_closed', schema: errorSchema },
        { status: 422, description: 'activities_absence_notice_invalid_range', schema: errorSchema },
      ],
    },
  },
}
