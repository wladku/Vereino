// `POST /api/people/imports/{id}/decisions` — `people.imports.decide_all` (#1796): one decision for every `review` row
// of an open import that still waits for one, in one transaction. `create` leaves a row with a possible match (same
// first and last name and birth date as a live person of the club) for a manual decision and names it in
// `possibleMatchRowNos`; `skip` decides every waiting row. `error` rows take no decision; the commit skips them, and the
// answer counts them. Send the import's lock token in the platform optimistic-lock header; the answer carries the
// import's new version. Undoable while the import is open.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import type { ImportBulkDecisionResult } from '../../../../commands/imports'
import { IMPORT_BULK_ACTIONS } from '../../../../lib/import-bulk-decisions'
import { IMPORT_FEATURES, importRouteContext, unauthorized } from '../../../imports-shared'
import { errorSchema } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: IMPORT_FEATURES },
}

const paramsSchema = z.object({ id: z.uuid() })
const bodySchema = z.object({ action: z.enum(IMPORT_BULK_ACTIONS) })

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const route = await importRouteContext(request)
    if (!route) return unauthorized()
    const body: unknown = await request.json().catch(() => ({}))
    const { result } = await route.ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, ImportBulkDecisionResult>('people.imports.decide_all', {
        input: { ...(typeof body === 'object' && body !== null ? body : {}), id },
        ctx: route.ctx,
      })
    return Response.json({
      ok: true,
      action: result.action,
      decided: result.decidedRowIds.length,
      possibleMatchRowNos: result.possibleMatchRowNos,
      errorRowCount: result.errorRowCount,
      updatedAt: result.record.updatedAt.toISOString(),
    })
  } catch (error: unknown) {
    return errorResponse(error, 'people.imports.decide_all')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'People',
  summary: 'Decide all waiting import rows',
  methods: {
    POST: {
      summary: 'Create or skip every review row still waiting for a decision',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [
        {
          status: 200,
          description: 'What the bulk decision changed',
          schema: z.object({
            ok: z.literal(true),
            action: z.enum(IMPORT_BULK_ACTIONS),
            decided: z.number().describe('The rows that got the decision'),
            possibleMatchRowNos: z
              .array(z.number())
              .describe('`create` only: the waiting rows left for a manual decision (a possible match), by row number'),
            errorRowCount: z.number().describe('The `error` rows of the import; the commit skips them'),
            updatedAt: z.string().describe("The import's new lock token"),
          }),
        },
      ],
      errors: [
        {
          status: 400,
          description: 'Malformed input, `lock_token_required` (no import lock token in the header)',
          schema: errorSchema,
        },
        {
          status: 403,
          description:
            '`scope_denied` or a missing feature; `scope_unlinked` — the account is not linked to a person of this club',
          schema: errorSchema,
        },
        { status: 404, description: 'Not found', schema: errorSchema },
        {
          status: 409,
          description: '`optimistic_lock_conflict`, `import_already_committed`, `import_cancelled`',
          schema: errorSchema,
        },
      ],
    },
  },
}
