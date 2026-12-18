// `POST|DELETE /api/training/exercises/{id}/publish` → `training.library.publish_exercise` /
// `training.library.withdraw_exercise` (exercise library spec phase 3, *API*, DD-EX08, DD-EX09, DD-EX11, BR-EX3;
// REQ-EX05; E52-S04, #1690). `POST { visibility, acceptTerms?, confirmImageRights? }` shares an own or club exercise in
// the library at `clubs` (clubs on Vereino) or `public`, up to the club's widest level; publishing again replaces the
// snapshot, raises its version and keeps its ratings. `DELETE` withdraws it. For whoever may change the exercise; an
// exercise the caller may not read (another coach's own one, another club's) answers 404.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { PublishExerciseResult, WithdrawExerciseResult } from '../../../../commands/exercise-library'
import { PUBLISH_VISIBILITIES } from '../../../../lib/library'
import { errorSchema } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['training.library.publish'] },
  DELETE: { requireAuth: true, requireFeatures: ['training.library.publish'] },
}

const paramsSchema = z.object({ id: z.uuid() })
const bodySchema = z.object({
  visibility: z.enum(PUBLISH_VISIBILITIES),
  acceptTerms: z.boolean().optional().describe('Accepts the library terms of the current version'),
  confirmImageRights: z
    .boolean()
    .optional()
    .describe('Confirms the rights to the image and that no child is recognisable on it; needed with an image'),
})

type RouteContext = { params: Promise<{ id: string }> }
const notFound = () => Response.json({ error: 'Not found', code: 'exercise_not_found' }, { status: 404 })

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return notFound()
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const input = { ...(body && typeof body === 'object' ? body : {}), id: params.data.id }
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, PublishExerciseResult>('training.library.publish_exercise', { input, ctx })
    return Response.json(
      {
        sharedId: result.sharedId,
        visibility: result.visibility,
        version: result.version,
        republished: result.republished,
        droppedAgeCategories: result.droppedAgeCategories,
      },
      { status: result.republished ? 200 : 201 },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'training.library.publish_exercise')
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return notFound()
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, WithdrawExerciseResult>('training.library.withdraw_exercise', {
        input: { id: params.data.id },
        ctx,
      })
    return Response.json({ ok: true })
  } catch (error: unknown) {
    return errorResponse(error, 'training.library.withdraw_exercise')
  }
}

const publishedSchema = z.object({
  sharedId: z.uuid(),
  visibility: z.enum(PUBLISH_VISIBILITIES),
  version: z.number().int(),
  republished: z.boolean(),
  droppedAgeCategories: z.array(z.string()).describe('The club’s own age categories the shared copy leaves out'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Share a training exercise in the library',
  methods: {
    POST: {
      summary: 'Publish an exercise to the shared library',
      description:
        'Copies a snapshot of the exercise (fields and tags; the club’s own age categories left out; the image without its metadata) into the library at `clubs` or `public`, up to the club’s widest level. The author’s name shows only with their name consent. Needs the library terms of the current version (`acceptTerms: true` once) and, with an image, `confirmImageRights: true`.',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [
        { status: 201, description: 'Published', schema: publishedSchema },
        { status: 200, description: 'Published again (a new version; the ratings stay)', schema: publishedSchema },
      ],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        {
          status: 403,
          description: '`visibility_above_club_level`, `exercise_not_editable`, `scope_unlinked`',
          schema: errorSchema,
        },
        { status: 404, description: '`exercise_not_found`, `library_not_configured`', schema: errorSchema },
        { status: 409, description: '`library_terms_required`', schema: errorSchema },
        { status: 422, description: '`exercise_image_rights_required`', schema: errorSchema },
      ],
    },
    DELETE: {
      summary: 'Withdraw an exercise from the shared library',
      description: 'Deletes the shared copy with its ratings, uses and reports.',
      responses: [{ status: 200, description: 'Withdrawn', schema: z.object({ ok: z.literal(true) }) }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`exercise_not_editable`', schema: errorSchema },
        {
          status: 404,
          description: '`exercise_not_found`, `exercise_not_published`, `library_not_configured`',
          schema: errorSchema,
        },
      ],
    },
  },
}
