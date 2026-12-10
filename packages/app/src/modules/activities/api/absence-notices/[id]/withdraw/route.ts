// `POST /api/activities/absence-notices/{id}/withdraw` (absence notices spec *API* row
// `activities.absence_notice.withdraw`; REQ-AN05; #1420): the notice was a mistake: every future session it holds goes
// back to no answer; past sessions keep their declarations. An optional reason (at most 200 characters, encrypted).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { AbsenceNoticeCommandResult } from '../../../../commands/absence-notices'
import { absenceNoticeWithdrawSchema } from '../../../../data/validators'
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
      'activities.absence_notice.withdraw',
      { input: { ...(typeof body === 'object' && body !== null ? body : {}), id }, ctx },
    )
    return Response.json(absenceNoticeWriteResult(result))
  } catch (error: unknown) {
    return errorResponse(error, 'activities.absence_notice.withdraw')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Withdraw an absence notice',
  methods: {
    POST: {
      summary: 'Withdraw a notice reported by mistake',
      description: '`updatedAt` is the version the client read; `reason` is optional.',
      requestBody: { contentType: 'application/json', schema: absenceNoticeWithdrawSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'The withdrawn notice', schema: absenceNoticeWriteResultSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        { status: 409, description: 'optimistic_lock_conflict, activities_absence_notice_closed', schema: errorSchema },
        { status: 422, description: 'activities_absence_notice_note_too_long', schema: errorSchema },
      ],
    },
  },
}
