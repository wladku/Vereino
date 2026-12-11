// `GET, PUT /api/activities/absence-notices/{id}` (absence notices spec *API* rows; DD-AN06, DD-AN07; #1420): one notice
// with its note — a staff read of a note is logged in `activities_contact_access_log` before it is returned
// (`occurrenceId` names the session the read came from) — and a change of its dates, category or note
// (`activities.absence_notice.update`, with the version the client read: 409 when stale). A notice of another club
// answers 404 like an unknown one.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import type { AbsenceNoticeCommandResult } from '../../../commands/absence-notices'
import { absenceNoticeUpdateSchema } from '../../../data/validators'
import { readAbsenceNotice } from '../../../services/absence-notices'
import { absenceNoticeDetailSchema, absenceNoticeWriteResultSchema, errorSchema } from '../../shared'
import { absenceNoticeWriteResult } from '../write-result'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.attendance.declare'] },
  PUT: { requireAuth: true, requireFeatures: ['activities.attendance.declare'] },
}

const paramsSchema = z.object({ id: z.uuid() })
const readQuerySchema = z.object({ occurrenceId: z.uuid().optional() }).strict()

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const query = readQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const notice = await readAbsenceNotice(ctx, scope, id, query.occurrenceId ?? null)
    return Response.json(notice, { headers: { 'cache-control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.absence_notice.read')
  }
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, AbsenceNoticeCommandResult>(
      'activities.absence_notice.update',
      { input: { ...(typeof body === 'object' && body !== null ? body : {}), id }, ctx },
    )
    return Response.json(absenceNoticeWriteResult(result))
  } catch (error: unknown) {
    return errorResponse(error, 'activities.absence_notice.update')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'One absence notice',
  methods: {
    GET: {
      summary: 'Read an absence notice with its note',
      description:
        'The person, a guardian, or staff of one of the person’s groups in the notice’s range. A staff read of a note is logged first (purpose `absence_note`).',
      query: readQuerySchema,
      responses: [{ status: 200, description: 'The notice', schema: absenceNoticeDetailSchema }],
      errors: [
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
      ],
    },
    PUT: {
      summary: 'Change an absence notice',
      description:
        'The whole notice again with `updatedAt`. Sessions it no longer covers get their declaration back to no answer where the row still holds the notice’s; newly covered sessions get its "no".',
      requestBody: { contentType: 'application/json', schema: absenceNoticeUpdateSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'The notice', schema: absenceNoticeWriteResultSchema }],
      errors: [
        { status: 400, description: 'Validation failed, lock_token_required', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        {
          status: 409,
          description: 'optimistic_lock_conflict, activities_absence_notice_closed',
          schema: errorSchema,
        },
        {
          status: 422,
          description:
            'activities_absence_notice_invalid_range, activities_absence_notice_past_start, activities_absence_notice_note_too_long',
          schema: errorSchema,
        },
      ],
    },
  },
}
