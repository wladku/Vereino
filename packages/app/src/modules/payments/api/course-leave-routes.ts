// The shared handler of the leave settlement decisions (course fees spec *API, Command, and Error Contracts* →
// `POST /api/course-leaves/{id}/confirm|waive`; Q-CF11 approved on #1456; #1492): the body goes to the command with the
// path's id; the answer is the settlement's new state and lock token.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { CourseLeaveCommandResult } from '../commands/course-leaves'
import { COURSE_LEAVE_STATUSES } from '../lib/course-leave'

export const courseLeaveDecisionResponseSchema = z.object({
  ok: z.literal(true),
  id: z.uuid(),
  status: z.enum(COURSE_LEAVE_STATUSES),
  refundAmount: z.number().int().describe('The refund recorded "to refund", grosz'),
  cancelledChargeIds: z.array(z.uuid()).describe('The open course charges the confirmation cancelled'),
  settlementChargeId: z
    .uuid()
    .nullable()
    .describe('The `course-settlement` charge issued when less was paid than owed'),
  updatedAt: z.string(),
})

export function courseLeaveDecisionHandler(
  commandId: 'payments.course_leaves.confirm' | 'payments.course_leaves.waive',
) {
  return async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
    try {
      const { id } = z.object({ id: z.uuid() }).parse(await context.params)
      const ctx = await commandContextForRequest(request)
      if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
      const body: unknown = await request.json().catch(() => ({}))
      const { result } = await ctx.container
        .resolve<CommandBus>('commandBus')
        .execute<unknown, CourseLeaveCommandResult>(commandId, {
          input: { ...(typeof body === 'object' && body !== null ? body : {}), id },
          ctx,
        })
      return Response.json({
        ok: true,
        id: result.entity.id,
        status: result.entity.status,
        refundAmount: result.entity.refundAmount,
        cancelledChargeIds: result.cancelledChargeIds,
        settlementChargeId: result.settlementChargeId,
        updatedAt: result.entity.updatedAt.toISOString(),
      })
    } catch (error: unknown) {
      return errorResponse(error, commandId)
    }
  }
}
