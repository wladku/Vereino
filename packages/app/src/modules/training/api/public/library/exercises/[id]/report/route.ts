// `POST /api/training/public/library/exercises/{id}/report` (exercise library spec phase 3, `/library/e/[id]`, DD-EX06;
// REQ-EX06; E52-S04, #1690): anyone may report a public shared exercise, once per client address (kept only as an
// HMAC), rate-limited. A public report does not count towards hiding it (that takes reports from three clubs); the
// operator sees it.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { reportExerciseSchema } from '../../../../../../lib/library-shared-exercises'
import { trainingErrors } from '../../../../../errors'
import {
  LIBRARY_PUBLIC_REPORT_RATE_LIMIT,
  clientAddress,
  errorSchema,
  libraryOf,
  reportBodySchema,
} from '../../../../../library-shared'

export const metadata = {
  POST: {
    requireAuth: false,
    rateLimit: { ...LIBRARY_PUBLIC_REPORT_RATE_LIMIT, keyPrefix: 'training_public_library_exercise_report' },
  },
}

const paramsSchema = z.object({ id: z.uuid() })

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return await trainingErrors.throw('exercise_not_found')
    const body: unknown = await request.json().catch(() => ({}))
    const parsed = reportExerciseSchema.safeParse({
      ...(body && typeof body === 'object' ? body : {}),
      exerciseId: params.data.id,
    })
    if (!parsed.success) return Response.json({ error: 'Invalid input' }, { status: 400 })
    const container = await createRequestContainer()
    const library = libraryOf({ container })
    await library.requireScope()
    const address = await clientAddress(request)
    await library.reportExerciseAsGuest(parsed.data.exerciseId, address, {
      reason: parsed.data.reason,
      note: parsed.data.note,
    })
    return Response.json({ ok: true }, { status: 201 })
  } catch (error: unknown) {
    return errorResponse(error, 'training.public.library.exercises.report')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Report a public library exercise',
  methods: {
    POST: {
      summary: 'Report a public shared exercise',
      description: 'Sessionless; one report per client address and exercise; rate-limited.',
      requestBody: { contentType: 'application/json', schema: reportBodySchema },
      responses: [{ status: 201, description: 'Reported', schema: z.object({ ok: z.literal(true) }) }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 404, description: '`exercise_not_found`, `library_not_configured`', schema: errorSchema },
        { status: 409, description: '`library_report_exists`', schema: errorSchema },
        { status: 429, description: 'Too many requests', schema: errorSchema },
      ],
    },
  },
}
