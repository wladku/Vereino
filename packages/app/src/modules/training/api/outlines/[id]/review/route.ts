// `POST /api/training/outlines/{id}/review` → `training.outlines.review` (season plan and inspection pack spec phase 3,
// *Outline review*, design choice 5; #2028): a coordinator of the outline's section or the club administrator approves a
// submitted outline or returns it with a note (required, at most 1000 characters), sending the `updatedAt` of the
// outline they read (409 `outline_changed` when it changed since). A returned outline's author gets an in-app notice.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { ReviewCommandResult } from '../../../../commands/review'
import { OUTLINE_REVIEW_STATUSES, REVIEW_DECISIONS, REVIEW_NOTE_MAX } from '../../../../lib/review'
import { errorSchema } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['training.outlines.review'] },
}

const paramsSchema = z.object({ id: z.uuid() })

const bodySchema = z.object({
  decision: z.enum(REVIEW_DECISIONS),
  note: z.string().max(REVIEW_NOTE_MAX).nullable().optional().describe('Required to return; at most 1000 characters'),
  updatedAt: z.string().describe('The `updatedAt` of the outline as the reviewer read it'),
})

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
    const body: unknown = await request.json().catch(() => ({}))
    const input = { ...(body && typeof body === 'object' ? body : {}), id: params.data.id }
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, ReviewCommandResult>('training.outlines.review', { input, ctx })
    return Response.json({
      id: result.entity.id,
      updatedAt: result.entity.updatedAt.toISOString(),
      reviewStatus: result.entity.reviewStatus,
    })
  } catch (error: unknown) {
    return errorResponse(error, 'training.outlines.review')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Review a training outline',
  methods: {
    POST: {
      summary: 'Approve a submitted outline or return it with a note',
      description:
        'For a coordinator of the outline’s section and the club administrator. Only a submitted outline, attached to a session or a recurring activity, unchanged since the reviewer read it. The status is informational and never blocks a session, attendance or the 72-hour lock.',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [{ status: 200, description: 'The outline’s review status', schema: reviewResponseSchema }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Missing feature `training.outlines.review`', schema: errorSchema },
        {
          status: 404,
          description: '`outline_not_in_scope`: unknown outline or outside the caller’s grants',
          schema: errorSchema,
        },
        {
          status: 409,
          description: '`outline_changed`, `outline_not_attached`, `outline_not_submitted`',
          schema: errorSchema,
        },
        { status: 422, description: '`note_required`, `note_too_long`', schema: errorSchema },
      ],
    },
  },
}
