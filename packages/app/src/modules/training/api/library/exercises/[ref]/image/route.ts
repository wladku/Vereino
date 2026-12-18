// `GET /api/training/library/exercises/{ref}/image` (exercise library spec phase 2, *API*, DD-EX04, DD-EX10; #1723):
// the image of an exercise of a listed outline (or, since #1690, of a listed shared exercise) the signed-in coach may see, read through `trainingLibrary` (the
// library tenant's file, metadata stripped at publish). 404 when the outline is not visible, the exercise changed or it
// has no image. Cached privately.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import { libraryExerciseRefSchema } from '../../../../../lib/library-shared-exercises'
import { trainingErrors } from '../../../../errors'
import { clubViewer, errorSchema, imageResponse, libraryOf } from '../../../../library-shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['training.library.use'] },
}

const paramsSchema = z.object({ ref: libraryExerciseRefSchema })

export async function GET(request: Request, context: { params: Promise<{ ref: string }> }): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return Response.json({ error: 'Not found' }, { status: 404 })
    const ctx = await commandContextForRequest(request)
    const viewer = ctx ? await clubViewer(ctx) : null
    if (!ctx || !viewer) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const file = await libraryOf(ctx).readExerciseImage(params.data.ref, viewer)
    if (!file) return await trainingErrors.throw('exercise_not_found')
    return imageResponse(file, false)
  } catch (error: unknown) {
    return errorResponse(error, 'training.library.exercises.image')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Training exercise library image',
  methods: {
    GET: {
      summary: 'Read the image of an exercise of a shared outline',
      responses: [{ status: 200, description: 'The image (JPEG, PNG or WebP)', schema: z.unknown() }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 404, description: '`exercise_not_found`, `library_not_configured`', schema: errorSchema },
      ],
    },
  },
}
