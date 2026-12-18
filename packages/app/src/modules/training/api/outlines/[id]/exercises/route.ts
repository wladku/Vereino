// `POST /api/training/outlines/{id}/exercises` → `training.outlines.load_exercise` (exercise library spec *API*, DD-EX03,
// DD-EX10, BR-EX1; REQ-EX02, REQ-EX04; #1690, #1723): loads a copy of an exercise the caller may read (`source.kind`
// `exercise`: an own or club exercise; `outline`: an exercise of a listed outline of the library, by its ref) at the end of `part` of an outline the caller may edit, with its origin and credit; the image is
// copied unless the outline already holds 12 (`imageSkipped`). `outlineUpdatedAt` is the outline's lock token. 409
// `part_full`, `outline_locked`, `exercise_changed`, `optimistic_lock_conflict`; 404 `exercise_not_found`. Undoable.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { LoadExerciseResult } from '../../../../commands/exercises'
import { loadExerciseSchema } from '../../../../lib/exercises'
import { errorSchema } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
}

const paramsSchema = z.object({ id: z.uuid() })

const loadedSchema = z.object({
  id: z.uuid(),
  updatedAt: z.string().describe('The outline’s new version'),
  part: z.enum(['warm_up', 'main', 'cool_down']),
  index: z.number().int().describe('The position of the loaded exercise in the part'),
  imageSkipped: z.boolean().describe('The outline already held 12 images: loaded without its image'),
})

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return Response.json({ error: 'Not found' }, { status: 404 })
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => null)
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, LoadExerciseResult>('training.outlines.load_exercise', {
        input: body && typeof body === 'object' ? { ...body, id: params.data.id } : { id: params.data.id },
        ctx,
      })
    return Response.json(
      {
        id: result.entity.id,
        updatedAt: result.entity.updatedAt.toISOString(),
        part: result.part,
        index: result.index,
        imageSkipped: result.imageSkipped,
      },
      { status: 201 },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'training.outlines.load_exercise')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Load an exercise into an outline',
  methods: {
    POST: {
      summary: 'Load an exercise into a part of an outline',
      description:
        'Appends a copy of an own or club exercise (`source.kind` `exercise`) or of an exercise of a listed library outline (`outline`, its ref from the library search) to `part`, with its source credited; a later change of the exercise never changes the outline. `outlineUpdatedAt` is the outline’s lock token.',
      requestBody: { contentType: 'application/json', schema: loadExerciseSchema.omit({ id: true }) },
      responses: [{ status: 201, description: 'Loaded', schema: loadedSchema }],
      errors: [
        { status: 400, description: 'Invalid input, `lock_token_required`', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`scope_denied`', schema: errorSchema },
        {
          status: 404,
          description: 'Unknown outline, `exercise_not_found`, `library_not_configured`',
          schema: errorSchema,
        },
        {
          status: 409,
          description: '`part_full`, `outline_locked`, `exercise_changed`, `optimistic_lock_conflict`',
          schema: errorSchema,
        },
      ],
    },
  },
}
