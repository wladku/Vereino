// `POST /api/training/library/exercises/{ref}/report` → `training.library.report_exercise` (exercise library spec
// phase 3, *API*, DD-EX06; REQ-EX06; E52-S04, #1690): `{ reason, note? }` for a shared or starter exercise (`ref` is its
// id), one per coach; reports from three clubs hide it until the operator decides
// (`yarn mercato training library-moderate … --exercise`). An exercise of an outline is reported through its outline
// (DD-EX05): 404 here.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { ReportExerciseResult } from '../../../../../commands/exercise-library'
import { errorSchema, reportBodySchema } from '../../../../library-shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['training.library.use'] },
}

const paramsSchema = z.object({ ref: z.uuid() })
const notFound = () => Response.json({ error: 'Not found', code: 'exercise_not_found' }, { status: 404 })

export async function POST(request: Request, context: { params: Promise<{ ref: string }> }): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return notFound()
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const input = { ...(body && typeof body === 'object' ? body : {}), exerciseId: params.data.ref }
    await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, ReportExerciseResult>('training.library.report_exercise', { input, ctx })
    return Response.json({ ok: true }, { status: 201 })
  } catch (error: unknown) {
    return errorResponse(error, 'training.library.report_exercise')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Report a library exercise',
  methods: {
    POST: {
      summary: 'Report a shared exercise',
      requestBody: { contentType: 'application/json', schema: reportBodySchema },
      responses: [{ status: 201, description: 'Reported', schema: z.object({ ok: z.literal(true) }) }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`scope_unlinked`', schema: errorSchema },
        { status: 404, description: '`exercise_not_found`, `library_not_configured`', schema: errorSchema },
        { status: 409, description: '`library_report_exists`', schema: errorSchema },
      ],
    },
  },
}
