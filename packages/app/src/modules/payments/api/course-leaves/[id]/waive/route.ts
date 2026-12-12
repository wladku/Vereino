// `POST /api/payments/course-leaves/{id}/waive` (course fees spec REQ-CF09, J-CF05; Q-CF11 approved on #1456; #1492): the
// treasurer or the club administrator waives a leaver's settlement — every charge stays as issued. Another club's
// id: 404.
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { courseLeaveWaiveSchema } from '../../../../data/validators'
import { courseLeaveDecisionHandler, courseLeaveDecisionResponseSchema } from '../../../course-leave-routes'
import { errorSchema } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['payments.course_leaves.manage'] },
}

export const POST = courseLeaveDecisionHandler('payments.course_leaves.waive')

export const openApi: OpenApiRouteDoc = {
  tag: 'Payments',
  summary: 'Waive a course leave settlement',
  methods: {
    POST: {
      summary: "Waive a leaver's settlement",
      description:
        'Send the proposal’s `updatedAt` and optionally a `reason` (1–200 characters). Nothing is cancelled, issued or refunded. Undoable from the audit log.',
      requestBody: { contentType: 'application/json', schema: courseLeaveWaiveSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'Waived', schema: courseLeaveDecisionResponseSchema }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'Unknown settlement (or another club’s)', schema: errorSchema },
        { status: 409, description: '`course_leave_stale` (decided or another version)', schema: errorSchema },
      ],
    },
  },
}
