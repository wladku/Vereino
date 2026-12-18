// `GET /api/training/public/library/exercises/{id}` (exercise library spec phase 3, `/library/e/[id]`, REQ-EX05;
// E52-S04, #1690): a shared exercise for anyone, without a session — only `public` and `listed` rows, read through
// `trainingLibrary` with its configured scope (no slug lookup, no club scope). 404 for anything else (a `clubs` one, a
// starter one until Q-EX07 makes the starter base public, a hidden or removed one). Rate-limited per client address.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { trainingErrors } from '../../../../errors'
import {
  LIBRARY_PUBLIC_RATE_LIMIT,
  errorSchema,
  libraryExerciseViewSchema,
  libraryOf,
} from '../../../../library-shared'

export const metadata = {
  GET: {
    requireAuth: false,
    rateLimit: { ...LIBRARY_PUBLIC_RATE_LIMIT, keyPrefix: 'training_public_library_exercise' },
  },
}

const paramsSchema = z.object({ id: z.uuid() })

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return await trainingErrors.throw('exercise_not_found')
    const container = await createRequestContainer()
    const view = await libraryOf({ container }).viewSharedExercise(params.data.id, { kind: 'public' })
    if (!view) return await trainingErrors.throw('exercise_not_found')
    return Response.json(view, { headers: { 'Cache-Control': 'public, s-maxage=60' } })
  } catch (error: unknown) {
    return errorResponse(error, 'training.public.library.exercises.read')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Public library exercise',
  methods: {
    GET: {
      summary: 'Read a public shared exercise',
      description: 'Sessionless. Only exercises shared with the public; no rating controls, no personal data.',
      responses: [{ status: 200, description: 'The exercise', schema: libraryExerciseViewSchema }],
      errors: [
        { status: 404, description: '`exercise_not_found`, `library_not_configured`', schema: errorSchema },
        { status: 429, description: 'Too many requests', schema: errorSchema },
      ],
    },
  },
}
