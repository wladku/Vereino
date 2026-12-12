// `POST /api/payments/course-leaves/{id}/confirm` (course fees spec REQ-CF09, J-CF05; Q-CF08, Q-CF11 approved on #1456;
// #1492): the treasurer or the club administrator confirms a leaver's settlement as proposed or with an edited refund
// and a reason — the open course charges are cancelled, a settlement charge asks for what is still owed, and the refund
// is put "to refund" (paid out through the existing refund paths, never automatically). Another club's id: 404.
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { courseLeaveConfirmSchema } from '../../../../data/validators'
import { courseLeaveDecisionHandler, courseLeaveDecisionResponseSchema } from '../../../course-leave-routes'
import { errorSchema } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['payments.course_leaves.manage'] },
}

export const POST = courseLeaveDecisionHandler('payments.course_leaves.confirm')

export const openApi: OpenApiRouteDoc = {
  tag: 'Payments',
  summary: 'Confirm a course leave settlement',
  methods: {
    POST: {
      summary: "Confirm a leaver's settlement",
      description:
        'Send the proposal’s `updatedAt`; optionally `refundAmount` (grosz) with a `reason` (1–200 characters). The open course charges with nothing paid are cancelled, a `course-settlement` charge of `owed − paid` is issued when less was paid than owed (due in 14 days), and the refund is listed "to refund". Undoable from the audit log while nothing was refunded since.',
      requestBody: { contentType: 'application/json', schema: courseLeaveConfirmSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'Confirmed', schema: courseLeaveDecisionResponseSchema }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Unknown settlement (or another club’s)', schema: errorSchema },
        {
          status: 409,
          description: '`course_leave_stale` (decided, another version, or a charge changed since: reload)',
          schema: errorSchema,
        },
        {
          status: 422,
          description: '`course_leave_refund_exceeds_paid`, `course_leave_reason_required` (an edited refund)',
          schema: errorSchema,
        },
      ],
    },
  },
}
