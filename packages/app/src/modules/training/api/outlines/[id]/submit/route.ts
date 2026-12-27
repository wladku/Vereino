// `POST /api/training/outlines/{id}/submit` → `training.outlines.submit` (season plan and inspection pack spec phase 3,
// *Outline review*, design choice 3; #2028): whoever may edit the outline submits it for the coordinator's review. Only
// an outline of a session or a recurring activity (409 `outline_not_attached`); a draft or returned outline becomes
// `submitted`, a submitted or approved one stays as it is. Informational only: it never blocks the session.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { ReviewCommandResult } from '../../../../commands/review'
import { OUTLINE_REVIEW_STATUSES } from '../../../../lib/review'
import { errorSchema } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
}

const paramsSchema = z.object({ id: z.uuid() })

const reviewResponseSchema = z.object({
  id: z.uuid(),
  updatedAt: z.string().describe('The outline’s new version'),
  reviewStatus: z.enum(OUTLINE_REVIEW_STATUSES),
})

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return Response.json({ error: 'Not found' }, { status: 404 })
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, ReviewCommandResult>('training.outlines.submit', { input: { id: params.data.id }, ctx })
    return Response.json({
      id: result.entity.id,
      updatedAt: result.entity.updatedAt.toISOString(),
      reviewStatus: result.entity.reviewStatus,
    })
  } catch (error: unknown) {
    return errorResponse(error, 'training.outlines.submit')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Submit a training outline for review',
  methods: {
    POST: {
      summary: 'Submit an outline for the coordinator’s review',
      description:
        'For whoever may edit the outline. A draft or returned outline of a session or a recurring activity becomes `submitted`; a submitted or approved one is answered unchanged. The status is informational and never blocks a session, attendance or the 72-hour lock.',
      responses: [{ status: 200, description: 'The outline’s review status', schema: reviewResponseSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Missing feature `training.outlines.write`', schema: errorSchema },
        {
          status: 404,
          description: '`outline_not_in_scope`: unknown outline or outside the caller’s grants',
          schema: errorSchema,
        },
        { status: 409, description: '`outline_not_attached`', schema: errorSchema },
      ],
    },
  },
}
