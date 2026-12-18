// `PUT /api/training/library/exercises/{ref}/rating` → `training.library.rate_exercise` (exercise library spec phase 3,
// *API*, BR-EX4, DD-EX06; REQ-EX06; E52-S04, #1690): `{ stars }` 1–5 for a shared or starter exercise (`ref` is its id),
// once per coach and changeable, only after the coach used it (closed a session whose outline holds a copy of it):
// 409 `rating_requires_use` otherwise. An exercise of an outline has no rating of its own (DD-EX05): 404.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { RateExerciseResult } from '../../../../../commands/exercise-library'
import { errorSchema } from '../../../../library-shared'

export const metadata = {
  PUT: { requireAuth: true, requireFeatures: ['training.library.use'] },
}

const paramsSchema = z.object({ ref: z.uuid() })
const bodySchema = z.object({ stars: z.number().int().min(1).max(5) })
const notFound = () => Response.json({ error: 'Not found', code: 'exercise_not_found' }, { status: 404 })

export async function PUT(request: Request, context: { params: Promise<{ ref: string }> }): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return notFound()
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const input = { ...(body && typeof body === 'object' ? body : {}), exerciseId: params.data.ref }
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, RateExerciseResult>('training.library.rate_exercise', { input, ctx })
    return Response.json({ stars: result.stars, averageRating: result.averageRating, ratingCount: result.ratingCount })
  } catch (error: unknown) {
    return errorResponse(error, 'training.library.rate_exercise')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Rate a library exercise',
  methods: {
    PUT: {
      summary: 'Rate a shared exercise after using it',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [
        {
          status: 200,
          description: 'The rating and the exercise’s new average',
          schema: z.object({
            stars: z.number().int(),
            averageRating: z.number().nullable(),
            ratingCount: z.number().int(),
          }),
        },
      ],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`scope_unlinked`', schema: errorSchema },
        { status: 404, description: '`exercise_not_found`, `library_not_configured`', schema: errorSchema },
        { status: 409, description: '`rating_requires_use`', schema: errorSchema },
      ],
    },
  },
}
