// `GET /api/training/public/library/exercises/{id}/image` (exercise library spec phase 3, `/library/e/[id]`, DD-EX10;
// E52-S04, #1690): the image of a `public`, `listed` shared exercise, without a session, read through
// `trainingLibrary` (the library tenant's file, metadata stripped at publish). 404 otherwise. Rate-limited.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { trainingErrors } from '../../../../../errors'
import { LIBRARY_PUBLIC_RATE_LIMIT, errorSchema, imageResponse, libraryOf } from '../../../../../library-shared'

export const metadata = {
  GET: {
    requireAuth: false,
    rateLimit: { ...LIBRARY_PUBLIC_RATE_LIMIT, keyPrefix: 'training_public_library_exercise_image' },
  },
}

const paramsSchema = z.object({ id: z.uuid() })

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return await trainingErrors.throw('exercise_not_found')
    const container = await createRequestContainer()
    const file = await libraryOf({ container }).readExerciseImage(params.data.id, { kind: 'public' })
    if (!file) return await trainingErrors.throw('exercise_not_found')
    return imageResponse(file, true)
  } catch (error: unknown) {
    return errorResponse(error, 'training.public.library.exercises.image')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Public library exercise image',
  methods: {
    GET: {
      summary: 'Read the image of a public shared exercise',
      description: 'Sessionless; the image without its metadata.',
      responses: [{ status: 200, description: 'The image (JPEG, PNG or WebP)' }],
      errors: [
        { status: 404, description: '`exercise_not_found`, `library_not_configured`', schema: errorSchema },
        { status: 429, description: 'Too many requests', schema: errorSchema },
      ],
    },
  },
}
