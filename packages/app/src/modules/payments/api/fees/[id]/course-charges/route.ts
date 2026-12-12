// `POST /api/payments/fees/{id}/course-charges` — `payments.course_charges.issue` (course fees spec *API, Command, and
// Error Contracts*, DD-CF07; REQ-CF02, REQ-CF03; Q-CF11 approved on #1456; #1489): issues the course fee's charges on
// the club's today — one per participant, late joiners pro rata — as a generation run of kind `course` and answers
// `{ generationId, created, skipped }`. Idempotent; undone from the generation list
// (`charge-generations/{id}/undo`) or the platform's undo of the command.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { ChargeGenerationResult } from '../../../../commands/generate'
import { errorSchema } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['payments.manage'] },
}

const paramsSchema = z.object({ id: z.uuid() })

const responseSchema = z.object({
  generationId: z.uuid(),
  created: z.number().int(),
  skipped: z.number().int().describe('Participants who already have a course charge of the fee'),
  payerMissing: z.number().int().describe('Created charges without a payer'),
})

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, ChargeGenerationResult>('payments.course_charges.issue', {
      input: { id },
      ctx,
    })
    const { summary } = result
    return Response.json(
      {
        generationId: summary.id,
        created: summary.created,
        skipped: summary.skipped,
        payerMissing: summary.payerMissing,
      },
      { status: 201 },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'payments.course_charges.issue')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Payments',
  summary: 'Issue course charges',
  methods: {
    POST: {
      summary: "Issue a course fee's charges",
      description:
        "Issues the course fee's charges on the club's today: one charge (`periodLabel` `course`) per participant of the fee's group on the issue day (and, before the term, on its first day), due on the fee's `dueOn` or 7 days after the issue once it passed. A participant who joined after the term start pays `price × sessions left / sessions in the term` (planned, not cancelled sessions of the group), or the full price under the rule `full`; one with no session left is not charged. Idempotent: participants with a live course charge are skipped. Errors: 400 invalid id, 403 `scope_denied`, 404 unknown fee, 409 `generation_in_progress`, 422 `course_fee_not_issuable` (not a course fee, or its term has ended).",
      responses: [{ status: 201, description: 'The summary of the issue', schema: responseSchema }],
      errors: [
        { status: 400, description: 'Invalid id', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        { status: 409, description: 'generation_in_progress', schema: errorSchema },
        { status: 422, description: 'course_fee_not_issuable', schema: errorSchema },
      ],
    },
  },
}
