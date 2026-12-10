// `GET /api/activities/absence-notices/preview` (absence notices spec *API* row `preview`; REQ-AN01; #1420): the
// sessions a notice would cover, for the form's "covers N sessions" line, and how many in the range had already
// started. Read only; the same grants as reporting it.
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { absenceNoticePreviewQuerySchema } from '../../../data/validators'
import { previewAbsenceNotice } from '../../../services/absence-notices'
import { absenceNoticePreviewSchema, errorSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.attendance.declare'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const query = absenceNoticePreviewQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const preview = await previewAbsenceNotice(ctx, scope, query)
    return Response.json(preview, { headers: { 'cache-control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.absence_notice.preview')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Preview an absence notice',
  methods: {
    GET: {
      summary: 'The sessions a notice would cover',
      description:
        'Planned, not started sessions of the person’s groups in the range (a `session` notice: its session). `skippedStarted` counts sessions in the range that had already started.',
      query: absenceNoticePreviewQuerySchema,
      responses: [{ status: 200, description: 'The covered sessions', schema: absenceNoticePreviewSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Unknown person or session', schema: errorSchema },
      ],
    },
  },
}
